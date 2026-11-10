import type { EventDefinition, EventScene } from '@district17/survival-engine';

export type EventIllustrationKind = 'visitor' | 'trader' | 'craftswoman' | 'noises' | 'supplies' | 'fire' | 'sickness'
  | 'trap' | 'trap-wreck' | 'beast' | 'beast-attack' | 'raid' | 'thief' | 'ruins' | 'cave' | 'chemical-depot' | 'swamp' | 'ship' | 'save-transfer' | 'signal';

interface EventArtwork {
  src: string;
  light: [number, number];
  atmosphere: 'dust' | 'embers' | 'vapor' | 'drips' | 'water' | 'signal';
  focus: string;
}

const artwork = (kind: EventIllustrationKind, light: [number, number], atmosphere: EventArtwork['atmosphere'] = 'dust', focus = '50% 50%'): EventArtwork => ({
  src: `/survival/assets/event-scenes-v2/${kind}.jpg`, light, atmosphere, focus,
});

/** One image per event, with local light and atmosphere aligned to its composition. */
export const EVENT_ARTWORKS: Record<EventIllustrationKind, EventArtwork> = {
  fire: artwork('fire', [61, 52], 'embers'),
  trader: artwork('trader', [51, 83]),
  craftswoman: artwork('craftswoman', [45, 27], 'dust', '50% 23%'),
  visitor: artwork('visitor', [25, 26], 'vapor', '50% 35%'),
  noises: artwork('noises', [30, 69]),
  supplies: artwork('supplies', [37, 83]),
  sickness: artwork('sickness', [56, 40]),
  trap: artwork('trap', [24, 69]),
  'trap-wreck': artwork('trap-wreck', [51, 46], 'dust', '50% 60%'),
  beast: artwork('beast', [66, 49], 'vapor'),
  'beast-attack': artwork('beast-attack', [53, 37], 'dust', '50% 35%'),
  raid: artwork('raid', [53, 54]),
  thief: artwork('thief', [28, 54]),
  ruins: artwork('ruins', [87, 25]),
  cave: artwork('cave', [42, 46], 'drips'),
  'chemical-depot': artwork('chemical-depot', [17, 36]),
  swamp: artwork('swamp', [43, 33], 'water'),
  ship: artwork('ship', [64, 61], 'vapor'),
  'save-transfer': artwork('save-transfer', [49, 66]),
  signal: artwork('signal', [48, 55], 'signal'),
};

const subjects: Array<[EventIllustrationKind, string[]]> = [
  ['save-transfer', ['Export / Import']],
  ['trader', ['The Nomad']],
  ['craftswoman', ['The Shady Builder']],
  ['visitor', ['The Beggar', 'The Mysterious Wanderer', 'The Scout', 'The Master', 'A Shivering Man']],
  ['noises', ['Noises']],
  ['fire', ['Fire']],
  ['sickness', ['Sickness', 'Plague', 'The Sick Man', 'Medical Wing']],
  ['beast', ['A Snarling Beast', 'A Strange Bird', 'A Two-Headed Creature', 'A Man-Eater', 'A Huge Lizard', 'A Feral Terror']],
  ['raid', ['A Military Raid', 'A Gaunt Man', 'A Scavenger', 'A Soldier', 'A Sniper', 'Martial Wing']],
  ['thief', ['The Thief']],
  ['cave', ['A Damp Cave', 'A Huge Borehole', 'The Coal Mine', 'The Iron Mine']],
  ['chemical-depot', ['The Sulphur Mine']],
  ['swamp', ['A Murky Swamp']],
  ['ship', ['A Crashed Ship', 'A Ravaged Battleship', 'Engineering Wing', 'Command Deck']],
  ['ruins', ['An Outpost', 'A Deserted Town', 'A Ruined City', 'An Old House', 'A Forgotten Battlefield', 'A Destroyed Village']],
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
  if (!scene?.combat && (scene?.loot || scene?.reward)) return 'supplies';
  for (const [kind, titles] of subjects) {
    if (titles.some(title => event.title === title || event.title === translate(title))) return kind;
  }
  return scene?.combat ? 'raid' : 'signal';
}
