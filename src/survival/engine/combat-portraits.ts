import type { MessageId } from './i18n/messages.js';
import type { EventScene } from './types.js';

// Rows in /survival/assets/combat-v1/ascii-atlas.png, each with four poses.
export const combatSpriteRows = [
  'wandererBlade', 'wanderer', 'wandererRifle', 'wandererThrust',
  'scavenger', 'soldier', 'crowd', 'mutant',
  'beast', 'lizard', 'bird', 'twoHeaded',
  'mechanicalBeast', 'robot', 'turret', 'arm',
  'swarm', 'crawlerPack', 'insect', 'tentacles',
] as const;

export type CombatSprite = typeof combatSpriteRows[number];
type WandererSprite = Extract<CombatSprite, `wanderer${string}`>;
export type EnemyPortrait = Exclude<CombatSprite, WandererSprite>;

export function wandererSprite(weapon: string): WandererSprite {
  switch (weapon) {
    case 'energy blade':
    case 'steel sword':
    case 'iron sword':
      return 'wandererBlade';
    case 'bone spear':
    case 'bayonet':
      return 'wandererThrust';
    case 'rifle':
    case 'laser rifle':
    case 'plasma rifle':
    case 'disruptor':
      return 'wandererRifle';
    default:
      return 'wanderer';
  }
}

export const blastPortrait = String.raw`
        \         .         /
      .  \        |        /  .
          '.      |      .'
   ---      \  .  |  .  /      ---
      '---.  \  \ | /  /  .---'
   -----------   \*/   -----------
      .---'  /  / | \  \  '---.
   ---      /  '  |  '  \      ---
          .'      |      '.
      '  /        |        \  '
        /         '         \
`;

const enemyAppearances: Readonly<Record<string, readonly [EnemyPortrait, MessageId?]>> = {
  'snarling beast': ['mechanicalBeast'],
  'gaunt man': ['scavenger'],
  'strange bird': ['bird'],
  'two-headed creature': ['twoHeaded'],
  'shivering man': ['scavenger'],
  'man-eater': ['mutant'],
  scavenger: ['scavenger', 'event.expedition.encounter.scavenger.name'],
  lizard: ['lizard', 'event.expedition.encounter.lizard.name'],
  'feral terror': ['beast'],
  soldier: ['soldier', 'event.expedition.encounter.soldier.name'],
  sniper: ['soldier', 'event.expedition.encounter.sniper.name'],
  beast: ['beast', 'event.expedition.enemy.beast'],
  'cave lizard': ['mechanicalBeast', 'event.expedition.enemy.crawler'],
  thug: ['scavenger', 'event.expedition.enemy.thug'],
  madman: ['scavenger', 'event.expedition.enemy.madman'],
  vigilante: ['scavenger', 'event.expedition.enemy.vigilante'],
  'frail man': ['scavenger', 'event.expedition.enemy.frailMan'],
  'old man': ['scavenger', 'event.expedition.enemy.oldMan'],
  squatters: ['crowd', 'event.expedition.enemy.squatters'],
  lizards: ['crawlerPack', 'event.expedition.enemy.crawlerPack'],
  bird: ['bird', 'event.expedition.enemy.bird'],
  rats: ['swarm', 'event.expedition.enemy.rats'],
  veteran: ['soldier', 'event.expedition.enemy.veteran'],
  commando: ['soldier', 'event.expedition.enemy.commando'],
  youth: ['scavenger', 'event.expedition.enemy.youth'],
  squatter: ['scavenger', 'event.expedition.enemy.squatter'],
  deformed: ['mutant', 'event.expedition.enemy.deformed'],
  tentacles: ['tentacles', 'event.expedition.enemy.tentacles'],
  man: ['scavenger', 'event.expedition.enemy.man'],
  chief: ['scavenger', 'event.expedition.enemy.chief'],
  'beastly matriarch': ['beast', 'event.expedition.enemy.beastlyMatriarch'],
  'mechanical guard': ['robot'],
  'mechanical quadruped': ['mechanicalBeast'],
  'broken medic': ['robot'],
  'defence turret': ['turret'],
  'chitinous horror': ['insect', 'event.expedition.enemy.arthropod'],
  'chitinous queen': ['insect', 'event.expedition.enemy.insect'],
  operative: ['scavenger', 'event.expedition.enemy.operative'],
  researcher: ['scavenger', 'event.expedition.enemy.researcher'],
  'ancient beast': ['beast'],
  'automated turret': ['turret'],
  'unruly welder': ['arm'],
  'unstable prototype': ['robot'],
  'murderous robot': ['robot'],
  'unstable automaton': ['robot'],
  'malformed experiment': ['mutant'],
  'immortal wanderer': ['mutant'],
};

export function enemyAppearance(scene: EventScene) {
  const enemy = scene.enemy ?? '';
  const appearance = Object.hasOwn(enemyAppearances, enemy) ? enemyAppearances[enemy] : undefined;
  return {
    portrait: scene.enemyPortrait ?? appearance?.[0] ?? (scene.plural ? 'crowd' : scene.ranged ? 'soldier' : 'scavenger'),
    nameId: appearance?.[1] ?? 'ui.native.combat.enemy',
  };
}
