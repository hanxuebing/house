import type { EventDefinition, EventScene } from '@district17/survival-engine';

export type EventIllustrationKind = 'visitor' | 'trader' | 'craftswoman' | 'noises' | 'supplies' | 'fire' | 'sickness'
  | 'trap' | 'trap-wreck' | 'beast' | 'beast-attack' | 'wild-encounter' | 'raid' | 'thief' | 'ruins' | 'cave'
  | 'chemical-depot' | 'swamp' | 'ship' | 'mothership' | 'mothership-interior' | 'engineering-blueprints'
  | 'swamp-caretaker' | 'swamp-ration-lesson' | 'battlefield' | 'abandoned-shaft' | 'thermal-station' | 'metal-warehouse'
  | 'camp-master' | 'camp-wanderer' | 'camp-wanderer-wood' | 'camp-wanderer-fiber' | 'camp-sick-visitor' | 'camp-threshold-firewood'
  | 'mothership-entry' | 'engineering-assembly' | 'engineering-engine-room' | 'engineering-repair-machine' | 'engineering-workshop'
  | 'medical-wing' | 'medical-cold-storage' | 'medical-dispatch' | 'security-training' | 'security-training-wreck'
  | 'command-deck' | 'command-deck-aftermath' | 'district-school' | 'district-clinic' | 'district-park-basket'
  | 'inner-city-hospital' | 'inner-city-hospital-interior' | 'inner-city-platform'
  | 'south-ridge-research' | 'south-ridge-gate' | 'south-ridge-gate-green' | 'south-ridge-data-center'
  | 'save-transfer' | 'signal';

interface EventArtwork {
  src: string;
  light: [number, number];
  atmosphere: 'dust' | 'embers' | 'vapor' | 'drips' | 'water' | 'signal';
}

const artwork = (kind: EventIllustrationKind, light: [number, number], atmosphere: EventArtwork['atmosphere'] = 'dust'): EventArtwork => ({
  src: `/survival/assets/event-scenes-v4/${kind}.jpg`, light, atmosphere,
});

/** Event and scene illustrations, with local light and atmosphere aligned to each composition. */
export const EVENT_ARTWORKS: Record<EventIllustrationKind, EventArtwork> = {
  fire: artwork('fire', [80, 40], 'embers'),
  trader: artwork('trader', [15, 26], 'dust'),
  craftswoman: artwork('craftswoman', [9, 36], 'dust'),
  visitor: artwork('visitor', [88, 55], 'vapor'),
  noises: artwork('noises', [51, 63]),
  supplies: artwork('supplies', [10, 70], 'dust'),
  sickness: artwork('sickness', [92, 67]),
  trap: artwork('trap', [33, 83]),
  'trap-wreck': artwork('trap-wreck', [45, 46]),
  beast: artwork('beast', [64, 51], 'vapor'),
  'beast-attack': artwork('beast-attack', [77, 24], 'dust'),
  'wild-encounter': artwork('wild-encounter', [57, 43], 'vapor'),
  raid: artwork('raid', [88, 42], 'dust'),
  thief: artwork('thief', [70, 26], 'dust'),
  ruins: artwork('ruins', [87, 25]),
  cave: artwork('cave', [56, 23], 'drips'),
  'chemical-depot': artwork('chemical-depot', [17, 36]),
  swamp: artwork('swamp', [83, 41], 'water'),
  ship: artwork('ship', [70, 66], 'vapor'),
  mothership: artwork('mothership', [66, 55], 'vapor'),
  'mothership-interior': artwork('mothership-interior', [52, 37]),
  'engineering-blueprints': artwork('engineering-blueprints', [52, 46]),
  'swamp-caretaker': artwork('swamp-caretaker', [47, 59], 'dust'),
  'swamp-ration-lesson': artwork('swamp-ration-lesson', [53, 56], 'vapor'),
  battlefield: artwork('battlefield', [57, 42]),
  'abandoned-shaft': artwork('abandoned-shaft', [48, 42]),
  'thermal-station': artwork('thermal-station', [54, 64], 'embers'),
  'metal-warehouse': artwork('metal-warehouse', [46, 38]),
  'camp-master': artwork('camp-master', [56, 39], 'dust'),
  'camp-wanderer': artwork('camp-wanderer', [41, 56], 'dust'),
  'camp-wanderer-wood': artwork('camp-wanderer-wood', [46, 53], 'dust'),
  'camp-wanderer-fiber': artwork('camp-wanderer-fiber', [46, 53], 'dust'),
  'camp-sick-visitor': artwork('camp-sick-visitor', [58, 40], 'dust'),
  'camp-threshold-firewood': artwork('camp-threshold-firewood', [49, 65], 'dust'),
  'mothership-entry': artwork('mothership-entry', [53, 40]),
  'engineering-assembly': artwork('engineering-assembly', [58, 45]),
  'engineering-engine-room': artwork('engineering-engine-room', [50, 43]),
  'engineering-repair-machine': artwork('engineering-repair-machine', [51, 47]),
  'engineering-workshop': artwork('engineering-workshop', [46, 53]),
  'medical-wing': artwork('medical-wing', [53, 41]),
  'medical-cold-storage': artwork('medical-cold-storage', [48, 52], 'vapor'),
  'medical-dispatch': artwork('medical-dispatch', [49, 42]),
  'security-training': artwork('security-training', [52, 45]),
  'security-training-wreck': artwork('security-training-wreck', [51, 60], 'dust'),
  'command-deck': artwork('command-deck', [52, 48]),
  'command-deck-aftermath': artwork('command-deck-aftermath', [58, 55]),
  'district-school': artwork('district-school', [52, 45]),
  'district-clinic': artwork('district-clinic', [55, 49]),
  'district-park-basket': artwork('district-park-basket', [49, 62], 'dust'),
  'inner-city-hospital': artwork('inner-city-hospital', [49, 42]),
  'inner-city-hospital-interior': artwork('inner-city-hospital-interior', [56, 46]),
  'inner-city-platform': artwork('inner-city-platform', [52, 43]),
  'south-ridge-research': artwork('south-ridge-research', [54, 53]),
  'south-ridge-gate': artwork('south-ridge-gate', [79, 53]),
  'south-ridge-gate-green': artwork('south-ridge-gate-green', [79, 53]),
  'south-ridge-data-center': artwork('south-ridge-data-center', [59, 49], 'signal'),
  'save-transfer': artwork('save-transfer', [49, 66]),
  signal: artwork('signal', [48, 55], 'signal'),
};

type SceneArtworks = Readonly<Record<string, EventIllustrationKind>>;

// A scene's setting takes precedence when the same panel also offers loot.
const sceneArtworks: ReadonlyArray<readonly [string, SceneArtworks]> = [
  ['event.expedition.southRidge.title', {
    start: 'south-ridge-research', patrol: 'south-ridge-research', vestibule: 'south-ridge-gate',
    guard: 'south-ridge-gate', guardWreck: 'south-ridge-gate', dataDoor: 'south-ridge-gate',
    greenLight: 'south-ridge-gate-green', serverRoom: 'south-ridge-data-center', copied: 'south-ridge-data-center',
  }],
  ['A Murky Swamp', { cabin: 'swamp-caretaker', talk: 'swamp-ration-lesson' }],
  ['A Military Raid', { start: 'raid' }],
  ['A Forgotten Battlefield', { start: 'battlefield' }],
  ['A Huge Borehole', { start: 'abandoned-shaft' }],
  ['Noises', { stuff: 'camp-threshold-firewood' }],
  ['The Mysterious Wanderer', {
    wood100: 'camp-wanderer-wood', wood500: 'camp-wanderer-wood',
    fur100: 'camp-wanderer-fiber', fur500: 'camp-wanderer-fiber',
  }],
  ['A Deserted Town', {
    a1: 'district-school', a3: 'district-clinic', c6: 'district-park-basket',
    end5: 'district-clinic', end6: 'district-clinic',
  }],
  ['A Ruined City', {
    a4: 'inner-city-hospital', b7: 'inner-city-hospital-interior', c3: 'inner-city-platform',
    c10: 'inner-city-hospital-interior', c13: 'inner-city-hospital-interior',
    end3: 'inner-city-platform', end10: 'inner-city-hospital-interior',
    end11: 'inner-city-hospital-interior', end14: 'inner-city-hospital-interior',
  }],
  ['Engineering Wing', {
    '1-1': 'engineering-assembly', '2-1a': 'engineering-assembly', '2-1b': 'engineering-assembly',
    '2-2': 'engineering-engine-room', '3-2a': 'engineering-engine-room', '3-2b': 'engineering-engine-room',
    '4': 'engineering-repair-machine', '4-heal': 'engineering-repair-machine',
    '5-2': 'engineering-workshop', '6': 'engineering-blueprints', '7-intro': 'engineering-workshop',
  }],
  ['Medical Wing', {
    '4': 'medical-wing', '5-1': 'medical-wing', '6-1a': 'medical-wing', '6-1b': 'medical-wing',
    '7-1': 'medical-dispatch', '11': 'medical-wing', '12-1': 'medical-cold-storage',
  }],
  ['Martial Wing', {
    '10': 'security-training', '11': 'security-training', '12': 'security-training', '13': 'security-training-wreck',
  }],
  ['Command Deck', {
    '4': 'command-deck', '5': 'command-deck', '6': 'command-deck', '7': 'command-deck-aftermath',
  }],
];

const subjects: Array<[EventIllustrationKind, string[]]> = [
  ['save-transfer', ['Export / Import']],
  ['trader', ['The Nomad']],
  ['craftswoman', ['The Shady Builder']],
  ['visitor', ['The Beggar', 'The Scout', 'A Shivering Man']],
  ['camp-master', ['The Master']],
  ['camp-wanderer', ['The Mysterious Wanderer']],
  ['noises', ['Noises']],
  ['fire', ['Fire']],
  ['sickness', ['Sickness', 'Plague']],
  ['camp-sick-visitor', ['The Sick Man']],
  ['beast', ['A Snarling Beast']],
  ['wild-encounter', ['A Strange Bird', 'A Two-Headed Creature', 'A Man-Eater', 'A Huge Lizard', 'A Feral Terror']],
  ['raid', ['A Military Raid', 'A Gaunt Man', 'A Scavenger', 'A Soldier', 'A Sniper']],
  ['thief', ['The Thief']],
  ['cave', ['A Damp Cave']],
  ['abandoned-shaft', ['A Huge Borehole']],
  ['battlefield', ['A Forgotten Battlefield']],
  ['thermal-station', ['The Coal Mine']],
  ['metal-warehouse', ['The Iron Mine']],
  ['chemical-depot', ['The Sulphur Mine']],
  ['swamp', ['A Murky Swamp']],
  ['ship', ['A Crashed Ship']],
  ['mothership', ['A Ravaged Battleship']],
  ['mothership-interior', ['Engineering Wing', 'Martial Wing', 'Medical Wing', 'Command Deck']],
  ['ruins', ['An Outpost', 'An Abandoned Town', 'A Deserted Town', 'A Ruined City', 'An Old House', 'A Destroyed Village']],
];

/** Presentation only: reads the current scene without running choices, rewards or onLoad. */
export function eventIllustration(
  event: EventDefinition | null, scene: EventScene | undefined, translate: (text: string) => string,
): EventIllustrationKind | null {
  if (!event) return null;
  if (event.title === 'A Ruined Trap' || event.title === translate('A Ruined Trap')) {
    return scene && scene === event.scenes.catch ? 'trap-wreck' : 'trap';
  }
  if (event.title === 'A Beast Attack' || event.title === translate('event.camp.beastAttack.title')) {
    return 'beast-attack';
  }
  const matchesTitle = (title: string) => event.title === title || event.title === translate(title);
  if (scene && matchesTitle('A Ravaged Battleship')) {
    if (scene.buttons?.engineering?.nextEvent === 'executioner-engineering' || scene === event.scenes['5'] || scene === event.scenes['7']) {
      return 'mothership-entry';
    }
    if (scene !== event.scenes.start && Object.values(event.scenes).includes(scene)) return 'mothership-interior';
  }
  if (scene) {
    const overrides = sceneArtworks.find(([title]) => matchesTitle(title))?.[1];
    if (overrides) {
      const match = Object.entries(overrides).find(([id]) => event.scenes[id] === scene);
      if (match) return match[1];
    }
  }
  if (scene?.combat && (scene.enemy === 'beastly matriarch' || scene.enemy === 'mechanical quadruped')) return 'beast';
  if (!scene?.combat && (scene?.loot || scene?.reward)) return 'supplies';
  for (const [kind, titles] of subjects) {
    if (titles.some(matchesTitle)) return kind;
  }
  return scene?.combat ? 'raid' : 'signal';
}
