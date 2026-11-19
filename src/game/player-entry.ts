import { gameApi } from './api';

type PrivacyPreferences = {doNotTrack?: string | null; globalPrivacyControl?: boolean};
export async function recordGameEntry(newGame: boolean, locale: string, privacy: PrivacyPreferences = navigator) {
  if (privacy.doNotTrack === '1' || privacy.globalPrivacyControl) return;
  try {
    await gameApi.post('player-entry', {mode: newGame ? 'new' : 'continue', locale}, {timeout: 2500});
  } catch { /* Metrics never participate in gameplay or saving. */ }
}
