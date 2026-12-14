// SIGILFALL TACTICS — static game data: classes, enemies, terrain, missions.
// Everything the rules and renderer need to know about *what exists* lives
// here; how it behaves lives in rules.js, ai.js and main.js.

export const COLS = 11;
export const ROWS = 8;

export const TERRAIN = {
  '.': { name: 'Sigil Stone', moveCost: 1, evade: 0, blurb: 'Open ground. No bonus, no mercy.' },
  B: { name: 'Bulwark', moveCost: 1, evade: 25, blurb: 'Neon barricade: +25 evade for whoever stands here.' },
  H: { name: 'High Sigil', moveCost: 2, evade: 0, blurb: 'Raised rune: +1 range, +15 hit, +2 damage.' },
  V: { name: 'Ember Vent', moveCost: 1, evade: 0, blurb: 'Burns for 3 at the start of your activation.' },
  S: { name: 'Moon Shrine', moveCost: 1, evade: 0, blurb: 'Heals 4 at the start of your activation.' },
  '#': { name: 'Obsidian Wall', moveCost: 99, evade: 0, blurb: 'Impassable. Blocks line of sight.' },
};

// Ability kinds understood by main.js resolveAbility():
//  strike  single enemy, bonus hit/damage, optional status
//  aoe     every enemy within radius of the target tile
//  line    every enemy on the straight line through the target
//  heal    single ally          buff  single ally (ap / shield / cleanse)
//  self    instant, no target   dash  move again, then strike adjacent
export const HEROES = {
  vanguard: {
    title: 'Vanguard', glyph: '◆', color: '#ffb02e', dark: '#7a4a00',
    hp: 36, move: 4, range: 1, dmg: 9, hit: 88, crit: 10, speed: 5, armor: 2,
    passive: 'Bulwark Aura — adjacent allies take 2 less damage.',
    abilities: [
      { id: 'slam', name: 'Aegis Slam', icon: '✚', ap: 1, cd: 3, range: 1, kind: 'strike', dmgBonus: 3, status: 'stun', desc: 'Heavy blow. Stuns the target for its next activation.' },
      { id: 'aegis', name: 'Banner Aegis', icon: '⬢', ap: 1, cd: 3, range: 0, kind: 'self', shield: 8, desc: '+8 shield to you and every adjacent ally.' },
    ],
  },
  lancer: {
    title: 'Lancer', glyph: '▲', color: '#00e5ff', dark: '#005b6b',
    hp: 29, move: 5, range: 2, dmg: 8, hit: 86, crit: 15, speed: 8, armor: 1,
    passive: 'Momentum — +2 damage after moving 3+ tiles this turn.',
    abilities: [
      { id: 'pierce', name: 'Piercing Lance', icon: '➤', ap: 1, cd: 2, range: 3, kind: 'line', dmgBonus: 1, desc: 'Skewers every enemy in a straight line. Ignores Bulwark.' },
      { id: 'vault', name: 'Sky Vault', icon: '↟', ap: 1, cd: 3, range: 3, kind: 'dash', desc: 'Leap to a tile within 3, then strike an adjacent enemy free.' },
    ],
  },
  arbalest: {
    title: 'Arbalest', glyph: '◎', color: '#ff2d95', dark: '#6e0f3f',
    hp: 25, move: 4, range: 4, dmg: 8, hit: 84, crit: 20, speed: 7, armor: 0,
    passive: 'Dead Ground — +10 hit against targets that have not moved.',
    abilities: [
      { id: 'deadeye', name: 'Deadeye Bolt', icon: '✦', ap: 1, cd: 3, range: 5, kind: 'strike', dmgBonus: 2, hitBonus: 25, critBonus: 35, desc: 'Near-certain hit, huge crit chance. Ignores Bulwark.' },
      { id: 'overwatch', name: 'Overwatch', icon: '◉', ap: 1, cd: 2, range: 0, kind: 'self', overwatch: true, desc: 'Shoot the first enemy that moves inside your range.' },
    ],
  },
  pyromancer: {
    title: 'Pyromancer', glyph: '✺', color: '#ff6a00', dark: '#6e2a00',
    hp: 24, move: 4, range: 3, dmg: 9, hit: 82, crit: 12, speed: 6, armor: 0,
    passive: 'Kindling — your hits leave targets Burning (2/turn).',
    abilities: [
      { id: 'nova', name: 'Ember Nova', icon: '✺', ap: 2, cd: 3, range: 3, kind: 'aoe', radius: 1, dmgBonus: 1, desc: '2 AP. Blasts a 3x3 area. Burns everyone caught in it.' },
      { id: 'ignite', name: 'Ignite', icon: '♨', ap: 1, cd: 2, range: 3, kind: 'strike', dmgBonus: -3, status: 'burn3', desc: 'Light hit, savage burn: 4 damage for 3 activations.' },
    ],
  },
  runesmith: {
    title: 'Runesmith', glyph: '✿', color: '#3dff8f', dark: '#0c5c33',
    hp: 27, move: 4, range: 3, dmg: 6, hit: 85, crit: 8, speed: 6, armor: 1,
    passive: 'Mend Aura — adjacent allies heal 2 at activation start.',
    abilities: [
      { id: 'mend', name: 'Moon Mend', icon: '♥', ap: 1, cd: 1, range: 3, kind: 'heal', amount: 11, desc: 'Restore 11 HP to an ally in range.' },
      { id: 'haste', name: 'Haste Rune', icon: '»', ap: 1, cd: 3, range: 3, kind: 'buff', desc: 'Ally gains +1 AP and +2 move next activation, cleansed.' },
    ],
  },
};

export const ENEMIES = {
  husk: {
    title: 'Husk Raider', glyph: '▼', color: '#b388ff', dark: '#3c2470',
    hp: 20, move: 4, range: 1, dmg: 7, hit: 80, crit: 8, speed: 6, armor: 0, renown: 60,
    blurb: 'Fast, fragile, always hunting your back line.',
  },
  stinger: {
    title: 'Venom Stinger', glyph: '✧', color: '#c6ff00', dark: '#4a5c00',
    hp: 17, move: 5, range: 2, dmg: 6, hit: 84, crit: 15, speed: 9, armor: 0, renown: 80,
    blurb: 'Poisons on hit. Kill it before it kites your heroes.',
  },
  brute: {
    title: 'Obsidian Brute', glyph: '■', color: '#ff5252', dark: '#661414',
    hp: 42, move: 3, range: 1, dmg: 12, hit: 76, crit: 10, speed: 3, armor: 3, renown: 140,
    blurb: 'A walking wall. Stun it, burn it, never trade blows.',
  },
  hexer: {
    title: 'Hexer', glyph: '☾', color: '#ea80fc', dark: '#57156b',
    hp: 19, move: 4, range: 3, dmg: 7, hit: 82, crit: 10, speed: 7, armor: 0, renown: 110,
    blurb: 'Curses heroes: -25 hit until cleansed or it dies.',
  },
  warden: {
    title: 'WARDEN OF THE NINTH SIGIL', glyph: '♛', color: '#ffd740', dark: '#6b4e00',
    hp: 78, move: 3, range: 2, dmg: 13, hit: 82, crit: 15, speed: 5, armor: 2, renown: 600,
    blurb: 'Boss. Below half HP it novas every hero within 2 tiles.',
  },
};

const SQUAD = [
  { cls: 'vanguard', name: 'MARA' },
  { cls: 'lancer', name: 'KAEL' },
  { cls: 'arbalest', name: 'SERA' },
  { cls: 'pyromancer', name: 'IGNIS' },
  { cls: 'runesmith', name: 'WREN' },
];

export const MISSIONS = [
  {
    id: 'ember-gate', name: 'I · THE EMBER GATE', par: 6,
    objective: 'Defeat every raider. Hold the Bulwarks, take the High Sigil.',
    brief: 'Raiders pour through the Ember Gate at dusk. Five banners, one grid, no retreat.',
    map: [
      '...........',
      '..B.....B..',
      '....#H#....',
      '.V...S...V.',
      '....#H#....',
      '..B.....B..',
      '...........',
      '....B.B....',
    ],
    heroes: [[1, 6], [3, 7], [0, 4], [2, 5], [1, 3]],
    foes: [
      ['husk', 9, 1], ['husk', 9, 6], ['stinger', 10, 3],
      ['brute', 8, 4], ['hexer', 10, 0], ['husk', 7, 7],
    ],
  },
  {
    id: 'sunken-archive', name: 'II · THE SUNKEN ARCHIVE', par: 8,
    objective: 'Defeat every guardian. Reinforcements arrive in round 3.',
    brief: 'The archive drowned a century ago. Its guardians never got the message.',
    map: [
      '..#.....#..',
      '..#.B.B.#..',
      '....S.V....',
      '.B..###..B.',
      '....H.H....',
      '.V..###..V.',
      '..B.....B..',
      '...........',
    ],
    heroes: [[4, 7], [6, 7], [3, 6], [7, 6], [5, 7]],
    foes: [
      ['stinger', 1, 0], ['stinger', 9, 0], ['hexer', 5, 0], ['brute', 5, 2],
      ['husk', 0, 3], ['husk', 10, 3], ['hexer', 9, 5], ['brute', 1, 5],
    ],
    reinforcements: { round: 3, foes: [['husk', 0, 0], ['stinger', 10, 7], ['husk', 10, 0]] },
  },
  {
    id: 'ninth-sigil', name: 'III · WARDEN OF THE NINTH SIGIL', par: 9,
    objective: 'Break the Warden. When it falls, the sigil — and the war — ends.',
    brief: 'Eight sigils lit. The ninth is guarded by something that remembers being a god.',
    map: [
      '....#H#....',
      '..B.....B..',
      '.V..#.#..V.',
      '....S.S....',
      '..B..H..B..',
      '.#.......#.',
      '....B.B....',
      '...........',
    ],
    heroes: [[3, 7], [7, 7], [1, 6], [9, 6], [5, 7]],
    foes: [
      ['warden', 5, 1], ['hexer', 2, 1], ['hexer', 8, 1], ['brute', 4, 3],
      ['brute', 6, 3], ['stinger', 0, 2], ['stinger', 10, 2], ['husk', 5, 0],
    ],
  },
];

export function squadFor(mission) {
  return SQUAD.map((s, i) => ({ ...s, x: mission.heroes[i][0], y: mission.heroes[i][1] }));
}

// A seeded skirmish map for endless replay: same squad, shuffled foes.
export function skirmishMission(seed) {
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const kinds = ['husk', 'husk', 'stinger', 'hexer', 'brute', 'stinger', 'husk', 'hexer'];
  const spots = [[9, 0], [10, 2], [8, 4], [10, 5], [9, 7], [7, 1], [10, 7], [8, 6]];
  const foes = kinds.map((k, i) => [k, spots[i][0], spots[i][1]]);
  for (let i = foes.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [foes[i][0], foes[j][0]] = [foes[j][0], foes[i][0]];
  }
  return {
    ...MISSIONS[0], id: 'skirmish', name: 'SKIRMISH · SEED ' + seed, par: 8,
    objective: 'Defeat the shuffled war-band. New seed, new problem.',
    brief: 'A training grid conjured from a seed. The banners demand a rematch.',
    foes,
  };
}
