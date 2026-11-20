import { gameApi } from './api';
import type { NativePlayerAction, NativeRuntime } from '@district17/survival-engine';

type PrivacyPreferences = {doNotTrack?: string | null; globalPrivacyControl?: boolean};
const optedOut = (privacy: PrivacyPreferences) => privacy.doNotTrack === '1' || privacy.globalPrivacyControl === true;

export async function recordGameEntry(newGame: boolean, locale: string, privacy: PrivacyPreferences = navigator) {
  if (optedOut(privacy)) return false;
  try {
    await gameApi.post('player-entry', {mode: newGame ? 'new' : 'continue', locale}, {timeout: 2500});
    return true;
  } catch { return false; }
}

type DeviceHints = { model?: string; architecture?: string; bitness?: string; platformVersion?: string };

type PlayerNavigator = PrivacyPreferences & {
  userAgent?: string;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  userAgentData?: {
    platform?: string;
    brands?: readonly { brand: string }[];
    getHighEntropyValues?(hints: string[]): Promise<DeviceHints>;
  };
};

type PlayerProgress = { stage: 'camp' | 'exploration' | 'launch' | 'flight' | 'finished'; explored: number };
type PlayerAction = NativePlayerAction | 'save-export';

export function readPlayerProgress(core: Pick<NativeRuntime, 'Engine' | 'Space' | 'World' | 'State'>): PlayerProgress {
  const world = core.World.state ?? core.State.game?.world;
  const map = world?.map;
  let visible = 0, total = 0;
  for (const [x, column] of (map ?? []).entries()) {
    for (const [y, tile] of column.entries()) {
      if (typeof tile !== 'string' || !tile) continue;
      total++;
      if (world?.mask?.[x]?.[y] === true) visible++;
    }
  }
  const stage = core.Engine.GAME_OVER || core.Space.done ? 'finished'
    : core.Engine.activeModule === core.Space ? 'flight'
    : core.State.game?.spaceShip ? 'launch'
    : total > 0 ? 'exploration' : 'camp';
  return { stage, explored: total ? Math.round(1000 * visible / total) / 10 : 0 };
}

const label = (value?: string) => Array.from((value ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim()).slice(0, 32).join('') || undefined;
const validNumber = (value: number | undefined, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= max ? value : undefined;

function describeDevice(source: PlayerNavigator): DeviceHints & {
  platform?: string; browser?: string; logicalCores?: number; memoryGiB?: number;
} {
  const hints = source.userAgentData;
  const brands = hints?.brands?.map(item => item.brand) ?? [];
  const ua = source.userAgent ?? '';
  const browser = [
    ['Edge', 'Microsoft Edge', /Edg(?:A|iOS)?\//], ['Opera', 'Opera', /OPR\/|OPiOS\//],
    ['Firefox', 'Firefox', /Firefox\/|FxiOS\//], ['Chrome', 'Google Chrome', /Chrome\/|CriOS\//],
    ['Chromium', 'Chromium', /Chromium\//], ['Safari', 'Safari', /Safari\//],
  ] as const;
  const platforms = [
    ['Android', /Android/], ['iOS', /iPhone|iPad|iPod/], ['Windows', /Windows/],
    ['Chrome OS', /CrOS/], ['macOS', /Macintosh/], ['Linux', /Linux/],
  ] as const;
  return {
    platform: label(hints?.platform) ?? platforms.find(([, pattern]) => pattern.test(ua))?.[0],
    browser: (browser.find(([, brand]) => brands.includes(brand)) ?? browser.find(([, , pattern]) => pattern.test(ua)))?.[0],
    logicalCores: Number.isInteger(source.hardwareConcurrency) ? validNumber(source.hardwareConcurrency, 1024) : undefined,
    memoryGiB: validNumber(source.deviceMemory, 128),
  };
}

export function startPlayerReporting(newGame: boolean, locale: string, readProgress: () => PlayerProgress, source: PlayerNavigator = navigator) {
  if (optedOut(source)) return { recordExport() {}, recordAction(_action: PlayerAction) {}, stop() {} };
  const device = describeDevice(source);
  let ready = false, stopped = false, sending = false, queued = false, exported = false;
  let lastSent = '', observedAt = 0, lastExplored = 0;
  let pendingActions: PlayerAction[] | undefined = [];

  async function sendAction(action: PlayerAction) {
    try {
      await fetch('/api/player-entry', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'action', action, locale }), keepalive: true,
      });
    } catch { /* Metrics must not interrupt gameplay. */ }
  }

  function recordAction(action: PlayerAction) {
    if (stopped || optedOut(source)) return;
    if (ready) void sendAction(action);
    else pendingActions?.push(action);
  }

  function snapshot() {
    if (!ready || optedOut(source)) return;
    const { stage, explored } = readProgress();
    // The ending clears the native save after the final sequence.
    if (stage !== 'finished' || explored > 0) lastExplored = explored;
    const reportedDevice = Object.values(device).some(value => value !== undefined) ? { ...device } : undefined;
    const summary = { mode: 'snapshot', stage, explored: lastExplored, exported, ...(reportedDevice && { device: reportedDevice }) };
    const signature = JSON.stringify(summary);
    if (signature === lastSent) return;
    observedAt = Math.max(Date.now(), observedAt + 1);
    return { signature, body: { ...summary, observedAt } };
  }

  async function flush() {
    if (stopped) return;
    if (sending) { queued = true; return; }
    try {
      const report = snapshot();
      if (!report) return;
      sending = true;
      await gameApi.post('player-entry', report.body, { timeout: 2500 });
      lastSent = report.signature;
    } catch { /* Metrics must not interrupt gameplay. */ }
    finally {
      sending = false;
      if (queued) { queued = false; void flush(); }
    }
  }

  const timer = setInterval(() => { void flush(); }, 30_000);
  void recordGameEntry(newGame, locale, source).then(async entered => {
    const initialActions = pendingActions ?? [];
    pendingActions = undefined;
    if (!entered || stopped || optedOut(source)) return;
    ready = true;
    initialActions.forEach(recordAction);
    void flush();
    try {
      const hints = await source.userAgentData?.getHighEntropyValues?.(['model', 'architecture', 'bitness', 'platformVersion']);
      if (!hints || stopped || optedOut(source)) return;
      const architecture = hints.architecture?.trim().toLowerCase() ?? '';
      const platformVersion = hints.platformVersion?.trim() ?? '';
      const hardware = {
        model: label(hints.model),
        architecture: /^[a-z0-9][a-z0-9_-]{0,23}$/.test(architecture) ? architecture : undefined,
        bitness: hints.bitness === '32' || hints.bitness === '64' ? hints.bitness : undefined,
        platformVersion: /^[0-9]{1,5}(\.[0-9]{1,5}){0,3}$/.test(platformVersion) && /[1-9]/.test(platformVersion) ? platformVersion : undefined,
      };
      if (Object.values(hardware).some(Boolean)) {
        Object.assign(device, hardware);
        void flush();
      }
    } catch { /* The browser may withhold high entropy device hints. */ }
  });

  return {
    recordExport() {
      exported = true;
      recordAction('save-export');
      void flush();
    },
    recordAction,
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      try {
        const report = snapshot();
        if (report) void fetch('/api/player-entry', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report.body), keepalive: true,
        }).catch(() => {});
      } catch { /* Unloading and saving must always proceed. */ }
    },
  };
}
