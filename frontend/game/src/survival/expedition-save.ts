import { addSouthRidgeLandmark, type NativeRuntime, type ResourceMap, type WorldSave } from '@district17/survival-engine';

/** Separate from the committed map: resuming an outing must never bank its rewards. */
export const EXPEDITION_SAVE_KEY = 'district17Expedition';
interface ExpeditionCheckpoint {
  version: 1;
  world: WorldSave;
  position: [number, number];
  health: number;
  water: number;
  outfit: ResourceMap;
  departureOutfit?: ResourceMap;
  foodMove: number;
  waterMove: number;
  fightMove: number;
  starvation: boolean;
  thirst: boolean;
  danger: boolean;
  seenAll: boolean;
  usedOutposts: Record<string, boolean>;
}
type ResumeWorld = NativeRuntime['World'] & {
  foodMove?: number; waterMove?: number; fightMove?: number;
  starvation?: boolean; thirst?: boolean; danger?: boolean; seenAll?: boolean;
  usedOutposts?: Record<string, boolean>;
  drawMap(): void;
  updateSupplies(): void;
  setTitle(): void;
};
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const nonnegative = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function validCheckpoint(value: unknown, size: number): value is ExpeditionCheckpoint {
  if (!object(value) || value.version !== 1 || !object(value.world) || !object(value.outfit) || !object(value.usedOutposts)) return false;
  const map = value.world.map, mask = value.world.mask, position = value.position;
  if (!Array.isArray(map) || map.length !== size || !Array.isArray(mask) || mask.length !== size || !Array.isArray(position) || position.length !== 2) return false;
  if (!position.every(n => Number.isInteger(n) && n >= 0 && n < size)) return false;
  if (!map.every(column => Array.isArray(column) && column.length === size && column.every(tile => typeof tile === 'string' && tile.length > 0 && tile.length < 32))) return false;
  if (!mask.every(column => Array.isArray(column) && column.length <= size && column.every(cell => cell === null || typeof cell === 'boolean'))) return false;
  if (!nonnegative(value.health) || value.health <= 0 || !nonnegative(value.water)) return false;
  if (!['foodMove', 'waterMove', 'fightMove'].every(key => nonnegative(value[key]))) return false;
  if (!['starvation', 'thirst', 'danger', 'seenAll'].every(key => typeof value[key] === 'boolean')) return false;
  if (!Object.values(value.outfit).every(nonnegative)) return false;
  return Object.entries(value.usedOutposts).every(([key, used]) => /^\d+,\d+$/.test(key) && typeof used === 'boolean');
}

/** Install before Engine.init; restore after init and before event restoration/UI connection.
 * Existing auto-save calls and the manual button both use Engine.saveGame. Movement
 * transactions defer intermediate native writes until consumption and discovery finish. */
export function installExpeditionSave(core: NativeRuntime, jquery: JQueryStatic, _document: Document): { restore(): void; dispose(): void } {
  const world = core.World as ResumeWorld;
  const nativeSave = core.Engine.saveGame;
  let ready = false, disposed = false, transactionDepth = 0, saveRequested = false;
  const restoreMethods: Array<() => void> = [];

  const capture = () => {
    if (core.Engine.activeModule !== world || world.dead || !world.state?.map || !world.state.mask || !(world.health > 0)) {
      delete core.State[EXPEDITION_SAVE_KEY]; return;
    }
    const checkpoint: ExpeditionCheckpoint = {
      version: 1, world: world.state, position: [...world.curPos], health: world.health, water: world.water,
      outfit: Object.fromEntries(Object.entries(core.Path.outfit ?? {}).filter(([, amount]) => nonnegative(amount))), foodMove: world.foodMove ?? 0, waterMove: world.waterMove ?? 0, fightMove: world.fightMove ?? 0,
      ...(world.departureOutfit && { departureOutfit: world.departureOutfit }),
      starvation: !!world.starvation, thirst: !!world.thirst, danger: !!world.danger, seenAll: !!world.seenAll,
      usedOutposts: world.usedOutposts ?? {},
    };
    core.State[EXPEDITION_SAVE_KEY] = clone(checkpoint);
  };
  const save = () => {
    if (disposed) return;
    if (transactionDepth) { saveRequested = true; return; }
    if (ready) capture();
    nativeSave.call(core.Engine);
  };
  core.Engine.saveGame = save;

  const transact = <T extends object, K extends keyof T>(owner: T, key: K) => {
    const native = owner[key];
    if (typeof native !== 'function') return;
    const wrapped = function(this: T, ...args: unknown[]) {
      transactionDepth++;
      let completed = false;
      try { const result = native.apply(this, args); completed = true; return result; }
      finally {
        transactionDepth--;
        if (!transactionDepth && ready && (completed || saveRequested)) {
          saveRequested = false;
          // Use the current outer wrapper so sibling event/log persistence runs too.
          core.Engine.saveGame();
        }
      }
    };
    owner[key] = wrapped as T[K];
    restoreMethods.push(() => { if (owner[key] === wrapped) owner[key] = native; });
  };
  transact(world, 'move'); transact(world, 'goHome'); transact(world, 'die'); transact(core.Path, 'embark');

  return {
    restore() {
      if (disposed || ready) return;
      const saved = core.State[EXPEDITION_SAVE_KEY];
      try {
        if (saved !== undefined && validCheckpoint(saved, world.RADIUS * 2 + 1) && world.panel?.length && typeof world.onArrival === 'function') {
          const checkpoint = clone(saved);
          // Construct the original controls without embark payment or doSpace rewards.
          core.Path.outfit = clone(checkpoint.outfit);
          world.onArrival();
          const committedMap = core.State.game?.world?.map;
          if (committedMap) {
            const x = committedMap.findIndex(column => column.includes(world.TILE.SOUTH_RIDGE));
            if (x >= 0) {
              const y = committedMap[x].indexOf(world.TILE.SOUTH_RIDGE);
              addSouthRidgeLandmark(checkpoint.world.map!, world.isTerrain, [x, y]);
            }
          }
          world.state = checkpoint.world;
          const departure = checkpoint.departureOutfit;
          if (object(departure) && Object.values(departure).every(nonnegative)) world.departureOutfit = departure;
          world.curPos = [...checkpoint.position];
          core.Path.outfit = checkpoint.outfit;
          core.State.outfit = core.Path.outfit;
          world.foodMove = checkpoint.foodMove; world.waterMove = checkpoint.waterMove; world.fightMove = checkpoint.fightMove;
          world.starvation = checkpoint.starvation; world.thirst = checkpoint.thirst; world.danger = checkpoint.danger; world.seenAll = checkpoint.seenAll;
          world.usedOutposts = checkpoint.usedOutposts; world.dead = false;
          world.setHp(checkpoint.health); world.setWater(checkpoint.water);
          core.Engine.activeModule = world;
          core.Engine.keyLock = false;
          (core.Engine as NativeRuntime['Engine'] & { tabNavigation: boolean }).tabNavigation = false;
          jquery('#outerSlider').stop(true, true).css({ left: '-700px', opacity: '1' });
          world.drawMap(); world.updateSupplies(); world.setTitle();
        } else if (saved !== undefined) delete core.State[EXPEDITION_SAVE_KEY];
      } finally { ready = true; }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const restore of restoreMethods.reverse()) restore();
      if (core.Engine.saveGame === save) core.Engine.saveGame = nativeSave;
    },
  };
}
