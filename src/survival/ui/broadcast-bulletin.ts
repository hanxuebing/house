import { message, type MessageId, type NativeRuntime } from '@district17/survival-engine';
import { hasLocation } from '../native-controls';
import type { SurvivalUiState } from './types';

const attentionBulletins = new Set<MessageId>([
  'story.broadcast.bulletin.ignite',
  'story.broadcast.bulletin.heat',
  'story.broadcast.bulletin.fuelShortage',
  'story.broadcast.bulletin.rationCrew',
  'story.broadcast.bulletin.rationArrival',
  'story.broadcast.bulletin.rationKitchen',
  'story.broadcast.bulletin.rationWork',
  'story.broadcast.bulletin.turnBack',
  'story.broadcast.bulletin.expeditionLost',
  'story.broadcast.bulletin.shipLocated',
  'story.broadcast.bulletin.alloy',
  'story.broadcast.bulletin.flight',
]);

/** Read the current obstacle from the simulation, without advancing it or scheduling a broadcast. */
export function broadcastBulletin(
  core: NativeRuntime,
  { locale, departurePhase, workspaceOpen, actions }: Pick<SurvivalUiState, 'locale' | 'departurePhase' | 'workspaceOpen' | 'actions'>,
) {
  const { Engine, State, Path, World, Ship, Space } = core;
  const { game, stores } = State;
  const buildings = game?.buildings;
  const module = Engine.activeModule;
  const shipFound = hasLocation(Ship);
  const t = (id: MessageId, ...details: string[]) => message(locale, id, ...details);
  const bulletin = (id: MessageId, ...details: string[]) => ({ text: t(id, ...details), attention: attentionBulletins.has(id) });
  const construction = () => t('ui.workspace.title.room');
  const packing = () => t('ui.workspace.pathLauncher');

  if (Engine.GAME_OVER) return bulletin('story.broadcast.bulletin.complete');
  if (module === Space) {
    return bulletin(departurePhase === 'cruising' || departurePhase === 'finishing' ? 'story.broadcast.bulletin.orbit' : 'story.broadcast.bulletin.flight');
  }
  if (module === World) {
    if (World.dead) return bulletin('story.broadcast.bulletin.expeditionLost');
    if (!shipFound && World.state?.ship) return bulletin('story.broadcast.bulletin.shipLocated');
    if (World.water <= 1 || (Path.outfit?.['cured meat'] ?? 0) <= 0) return bulletin('story.broadcast.bulletin.turnBack');
    return bulletin(shipFound ? 'story.broadcast.bulletin.fieldSalvage' : 'story.broadcast.bulletin.fieldSearch');
  }

  if (shipFound && !(module === Path && workspaceOpen)) {
    if ((game?.spaceShip?.hull ?? 0) > 0) return bulletin('story.broadcast.bulletin.launch', t('ui.flight.native.launch'));
    if ((stores?.['alien alloy'] ?? 0) > 0) return bulletin('story.broadcast.bulletin.reinforce', t('ui.flight.native.reinforce'));
    return bulletin('story.broadcast.bulletin.alloy', packing());
  }

  if (hasLocation(Path)) {
    if ((Path.outfit?.['cured meat'] ?? 0) > 0) return bulletin('story.broadcast.bulletin.depart', packing(), t('ui.action.depart'));
    if ((stores?.['cured meat'] ?? 0) > 0) return bulletin('story.broadcast.bulletin.pack', packing());
    if (!game?.population) {
      return buildings?.hut ? bulletin('story.broadcast.bulletin.rationArrival') : bulletin('story.broadcast.bulletin.rationCrew', construction());
    }
    if (!(buildings?.smokehouse ?? 0)) return bulletin('story.broadcast.bulletin.rationKitchen', construction());
    return bulletin('story.broadcast.bulletin.rationWork', t('ui.workspace.title.outside'));
  }

  const gatherOpen = hasLocation(core.Outside);
  const builder = game?.builder?.level ?? -1;
  const fire = game?.fire?.value ?? 0;
  if (builder === 3) return bulletin('story.broadcast.bulletin.builderReady', construction());
  if (!gatherOpen && fire <= 0) return bulletin('story.broadcast.bulletin.ignite', t('ui.action.fire.light'));
  if (!gatherOpen && (fire >= 3 || builder >= 4)) return bulletin('story.broadcast.bulletin.shelter', t('ui.action.gather'));
  if (builder < 3) {
    if (gatherOpen && fire < 3 && actions.fire.statusId === 'shortage') return bulletin('story.broadcast.bulletin.fuelShortage', t('ui.action.gather'));
    if (fire < 3) return bulletin('story.broadcast.bulletin.heat', t(fire > 0 ? 'ui.action.fire.stoke' : 'ui.action.fire.light'));
    return bulletin('story.broadcast.bulletin.recovery', t('ui.action.gather'));
  }
  if (buildings?.['trading post']) return bulletin('story.broadcast.bulletin.navigation', construction());
  if (game?.population) return bulletin('story.broadcast.bulletin.workers', t('ui.workspace.title.outside'));
  if (buildings?.hut) return bulletin('story.broadcast.bulletin.housing', t('ui.action.gather'));
  if (!buildings?.trap) return bulletin('story.broadcast.bulletin.firstTrap', t('ui.action.gather'), construction());
  if (!buildings.cart) return bulletin('story.broadcast.bulletin.cart', t('ui.action.traps'));
  return bulletin('story.broadcast.bulletin.settlement', construction());
}
