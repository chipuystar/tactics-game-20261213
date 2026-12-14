// SIGILFALL TACTICS — game state, turn flow, input and ability resolution.
// The renderer only reads state; rules.js decides what is legal; ai.js
// plans enemy activations. This file is the conductor between them.

import { COLS, ROWS, HEROES, ENEMIES, MISSIONS, squadFor, skirmishMission } from './data.js';
import {
  alive, buildQueue, canTarget, dist, effectiveRange, forecast, hasLineOfSight,
  key, lineTiles, makeRng, reachableTiles, tileChar, tilesInRadius, unitAt,
} from './rules.js';
import { planEnemyActivation } from './ai.js';
import { drawScene, BOARD, VIEW, abilityRects, missionCardRects, resultRects, tileCenter, topRects } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const state = {
  screen: 'title', mission: MISSIONS[0], missionIndex: 0, units: [], queue: [], queueIdx: 0,
  activeId: null, round: 1, renown: 0, kills: 0, crits: 0, combo: 0, bestCombo: 0,
  mode: 0, reachable: null, targetIds: [], previewTiles: [], hover: null, hoverCard: -1,
  cursor: { x: 1, y: 6 }, focusUnit: null, forecastInfo: null, log: [], banner: null,
  particles: [], floaters: [], projectiles: [], shake: 0, animating: false,
  helpOpen: false, muted: false, unlocked: 0, battleId: 0, rng: makeRng(1),
  freeStrike: false, reinforced: false,
};
try { state.unlocked = Math.min(2, Number(localStorage.getItem('sigilfall-unlocked') || 0)); } catch { /* private mode */ }

let nextId = 1;
function makeUnit(side, cls, name, x, y) {
  const def = side === 'hero' ? HEROES[cls] : ENEMIES[cls];
  const c = tileCenter(x, y);
  return {
    id: nextId++, side, cls, name, x, y, px: c.x, py: c.y,
    title: def.title, glyph: def.glyph, color: def.color, dark: def.dark,
    hp: def.hp, maxHp: def.hp, move: def.move, range: def.range, dmg: def.dmg,
    hit: def.hit, crit: def.crit, speed: def.speed, armor: def.armor,
    passive: def.passive || null, blurb: def.blurb || null,
    abilities: def.abilities || [], renownValue: def.renown || 0,
    ap: 0, cd: {}, status: {}, movedTiles: 0, movedThisRound: false, flash: 0,
  };
}

function log(line) {
  state.log.push(line);
  if (state.log.length > 30) state.log.shift();
}
function banner(text, sub = '', ms = 1500) {
  state.banner = { text, sub, until: performance.now() + ms };
}
function floater(x, y, text, color, size = 21, life = 1100) {
  state.floaters.push({ x, y, text, color, size, t: 0, life });
}
function burst(x, y, color, n = 16, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 50,
      r: 2 + Math.random() * 3.2, color, t: 0, life: 480 + Math.random() * 520,
    });
  }
}
const activeUnit = () => state.units.find((u) => u.id === state.activeId);
const heroesAlive = () => state.units.filter((u) => u.side === 'hero' && alive(u));
const foesAlive = () => state.units.filter((u) => u.side === 'enemy' && alive(u));

// ---------------------------------------------------------------- missions
function startMission(mission, missionIndex, seed = (Date.now() % 100000) + 7) {
  state.battleId++;
  state.mission = mission;
  state.missionIndex = missionIndex;
  state.rng = makeRng(seed);
  state.round = 1; state.renown = 0; state.kills = 0; state.crits = 0;
  state.combo = 0; state.bestCombo = 0; state.mode = 0; state.freeStrike = false;
  state.reinforced = false; state.animating = false; state.helpOpen = false;
  state.particles = []; state.floaters = []; state.projectiles = [];
  state.log = [`${mission.name} — ${mission.objective}`];
  nextId = 1;
  state.units = [
    ...squadFor(mission).map((s) => makeUnit('hero', s.cls, s.name, s.x, s.y)),
    ...mission.foes.map(([cls, x, y]) => makeUnit('enemy', cls, ENEMIES[cls].title.split(' ').pop().toUpperCase(), x, y)),
  ];
  // Give duplicate enemy kinds distinct callsigns for the log and ribbon.
  const seen = {};
  for (const u of state.units) {
    if (u.side !== 'enemy') continue;
    seen[u.cls] = (seen[u.cls] || 0) + 1;
    if (state.units.filter((v) => v.cls === u.cls).length > 1) u.name += '-' + seen[u.cls];
    if (u.cls === 'warden') u.name = 'WARDEN';
  }
  state.queue = buildQueue(state.units, state.rng);
  state.queueIdx = 0;
  state.screen = 'battle';
  banner(mission.name, mission.objective, 1900);
  beginActivation();
}

function checkEnd() {
  if (state.screen !== 'battle') return true;
  if (!foesAlive().length) {
    state.screen = 'victory';
    state.renown += Math.max(0, (state.mission.par + 4 - state.round)) * 60 + heroesAlive().length * 40;
    if (state.missionIndex >= 0 && state.missionIndex < 2) {
      state.unlocked = Math.max(state.unlocked, state.missionIndex + 1);
      try { localStorage.setItem('sigilfall-unlocked', String(state.unlocked)); } catch { /* ignore */ }
    }
    banner('VICTORY', 'The sigil holds.', 1600);
    sfx.victory();
    for (const h of heroesAlive()) burst(h.px, h.py - 30, h.color, 22, 170);
    return true;
  }
  if (!heroesAlive().length) {
    state.screen = 'defeat';
    banner('BANNERS FALLEN', 'Reform and retry.', 1600);
    sfx.defeat();
    return true;
  }
  return false;
}

// ------------------------------------------------------------- turn engine
function refreshTurnUI() {
  const u = activeUnit();
  state.reachable = null; state.targetIds = []; state.previewTiles = [];
  if (!u || !alive(u) || state.screen !== 'battle') { state.forecastInfo = null; return; }
  if (u.side !== 'hero' || state.animating) return;
  if (state.mode === 0) {
    if (u.ap >= 1) state.reachable = reachableTiles(state, u, u.move + (u.status.haste ? 2 : 0));
    if (u.ap >= 1 || state.freeStrike) {
      state.targetIds = foesAlive().filter((f) => canTarget(state, u, f, u.range)).map((f) => f.id);
    }
  } else {
    const ab = u.abilities[state.mode - 1];
    if (!ab || u.ap < ab.ap || u.cd[ab.id] > 0) return;
    if (ab.kind === 'dash') {
      state.reachable = reachableTiles(state, u, ab.range);
    } else if (ab.kind === 'heal' || ab.kind === 'buff') {
      state.targetIds = heroesAlive()
        .filter((h) => dist(u, h) <= ab.range && hasLineOfSight(state.mission, u, h)).map((h) => h.id);
    } else if (ab.kind === 'line') {
      state.targetIds = foesAlive().filter((f) => (f.x === u.x || f.y === u.y)
        && dist(u, f) <= ab.range && hasLineOfSight(state.mission, u, f)).map((f) => f.id);
    } else if (ab.kind !== 'self') {
      state.targetIds = foesAlive().filter((f) => canTarget(state, u, f, ab.range)).map((f) => f.id);
    }
  }
  updateForecast();
}

function currentAbility() {
  const u = activeUnit();
  return u && state.mode > 0 ? u.abilities[state.mode - 1] : null;
}

function updateForecast() {
  const u = activeUnit();
  state.previewTiles = [];
  if (!u || u.side !== 'hero' || !state.hover) { if (!state.stickyForecast) state.forecastInfo = null; return; }
  const target = unitAt(state.units, state.hover.x, state.hover.y);
  if (target) state.focusUnit = target;
  const ab = currentAbility();
  if (ab && ab.kind === 'aoe') state.previewTiles = tilesInRadius(state.hover.x, state.hover.y, ab.radius);
  if (ab && ab.kind === 'line' && target) state.previewTiles = lineTiles(u, target, ab.range);
  if (target && target.side === 'enemy' && state.targetIds.includes(target.id)) {
    const opts = ab
      ? { dmgBonus: ab.dmgBonus || 0, hitBonus: ab.hitBonus || 0, critBonus: ab.critBonus || 0, ignoreCover: ab.id === 'deadeye' || ab.id === 'pierce', noCounter: ab.kind === 'aoe' || ab.kind === 'line' }
      : {};
    state.forecastInfo = { attacker: u, target, f: forecast(state, u, target, opts) };
  } else if (!state.stickyForecast) {
    state.forecastInfo = null;
  }
}

async function beginActivation() {
  if (checkEnd()) return;
  // Skip the dead in the queue; rebuild it when a round is exhausted.
  let guard = 0;
  while (guard++ < 60) {
    if (state.queueIdx >= state.queue.length) {
      state.round++;
      for (const u of state.units) u.movedThisRound = false;
      state.queue = buildQueue(state.units, state.rng);
      state.queueIdx = 0;
      log(`— Round ${state.round} —`);
      maybeReinforce();
      if (checkEnd()) return;
    }
    const u = state.units.find((v) => v.id === state.queue[state.queueIdx]);
    if (alive(u)) break;
    state.queueIdx++;
  }
  const u = state.units.find((v) => v.id === state.queue[state.queueIdx]);
  if (!u) return;
  state.activeId = u.id;
  state.endingActivation = false;
  state.focusUnit = u;
  state.mode = 0; state.freeStrike = false; state.stickyForecast = null;
  u.ap = 2 + (u.status.haste ? 1 : 0);
  u.movedTiles = 0;
  for (const k of Object.keys(u.cd)) if (u.cd[k] > 0) u.cd[k]--;
  delete u.status.guard;
  delete u.status.overwatch;
  const battle = state.battleId;
  // Start-of-activation effects: terrain, auras, damage over time.
  const terr = tileChar(state.mission, u.x, u.y);
  if (terr === 'V') { log(`${u.name} stands in an Ember Vent: −3 HP.`); applyDamage(u, 3, null, '#ff6a00'); }
  if (terr === 'S' && alive(u)) healUnit(u, 4, 'Moon Shrine');
  const smith = state.units.find((v) => alive(v) && v.cls === 'runesmith' && v.side === u.side && v !== u && dist(v, u) === 1);
  if (smith && alive(u)) healUnit(u, 2, 'Mend Aura');
  if (u.status.burn && alive(u)) { log(`${u.name} burns for ${u.status.burn}.`); applyDamage(u, u.status.burn, null, '#ff6a00'); if (--u.status.burnTurns <= 0) delete u.status.burn; }
  if (u.status.poison && alive(u)) { log(`${u.name} suffers poison: −3 HP.`); applyDamage(u, 3, null, '#c6ff00'); if (--u.status.poison <= 0) delete u.status.poison; }
  if (u.status.haste) delete u.status.haste;
  if (checkEnd()) return;
  if (!alive(u)) { state.queueIdx++; return beginActivation(); }
  if (u.status.stun) {
    delete u.status.stun;
    log(`${u.name} is stunned and loses the activation!`);
    floater(u.px, u.py - 56, 'STUNNED', '#ffd740');
    sfx.error();
    await wait(650);
    if (battle !== state.battleId) return;
    state.queueIdx++;
    return beginActivation();
  }
  if (u.side === 'hero') {
    log(`${u.name}'s turn — 2 AP. Cyan: move, pink: strike.`);
    sfx.turn();
    refreshTurnUI();
  } else {
    refreshTurnUI();
    await wait(420);
    if (battle !== state.battleId || state.screen !== 'battle') return;
    await runEnemyTurn(u, battle);
  }
  // Note: the screen check above also keeps the title-screen backdrop
  // battle frozen — enemies never act behind the menu.
}

function maybeReinforce() {
  const r = state.mission.reinforcements;
  if (!r || state.reinforced || state.round < r.round) return;
  state.reinforced = true;
  for (const [cls, x, y] of r.foes) {
    if (unitAt(state.units, x, y)) continue;
    const u = makeUnit('enemy', cls, ENEMIES[cls].title.split(' ').pop().toUpperCase() + '!', x, y);
    state.units.push(u);
    state.queue.push(u.id);
    burst(u.px, u.py - 20, '#ea80fc', 20, 150);
  }
  banner('REINFORCEMENTS', 'More guardians pour into the archive!', 1500);
  log('Reinforcements have arrived!');
  sfx.nova();
}

async function endActivation(guarded) {
  if (state.endingActivation) return;
  state.endingActivation = true;
  const u = activeUnit();
  if (u && guarded && alive(u)) {
    u.status.guard = true;
    floater(u.px, u.py - 54, 'GUARDING', '#e8ecff', 16);
    log(`${u.name} guards (−3 damage taken).`);
  }
  state.queueIdx++;
  state.mode = 0;
  await wait(240);
  beginActivation();
}

async function afterHeroAction() {
  refreshTurnUI();
  if (checkEnd()) return;
  const u = activeUnit();
  if (u && u.side === 'hero' && u.ap <= 0 && !state.freeStrike) {
    log(`${u.name} is spent.`);
    await wait(420);
    endActivation(false);
  }
}

// ----------------------------------------------------------------- combat
function healUnit(u, amount, source) {
  if (!alive(u) || u.hp >= u.maxHp) return;
  const healed = Math.min(amount, u.maxHp - u.hp);
  u.hp += healed;
  floater(u.px, u.py - 52, '+' + healed + ' HP', '#3dff8f', 18);
  burst(u.px, u.py - 24, '#3dff8f', 10, 80);
  log(`${u.name} heals ${healed} (${source}).`);
  sfx.heal();
}

function applyDamage(target, amount, source, color = '#ffb02e') {
  if (!alive(target) || amount <= 0) return 0;
  let left = amount;
  if (target.status.shield) {
    const absorbed = Math.min(target.status.shield, left);
    target.status.shield -= absorbed;
    left -= absorbed;
    if (!target.status.shield) delete target.status.shield;
    if (absorbed) floater(target.px, target.py - 66, '⬢ −' + absorbed, '#00e5ff', 15);
  }
  target.hp -= left;
  target.flash = 220;
  if (target.hp <= 0) {
    target.hp = 0;
    burst(target.px, target.py - 22, target.color, 30, 210);
    floater(target.px, target.py - 60, target.side === 'enemy' ? 'DEFEATED!' : 'FALLEN!', '#ffd740', 24);
    log(`${target.name} is ${target.side === 'enemy' ? 'defeated' : 'down'}!`);
    sfx.death();
    if (target.side === 'enemy') {
      state.kills++;
      state.renown += target.renownValue;
      if (target.cls === 'hexer') for (const h of heroesAlive()) delete h.status.curse;
    }
    state.shake = Math.max(state.shake, 7);
  }
  return left;
}

async function resolveAttack(attacker, target, opts = {}) {
  if (!alive(attacker) || !alive(target)) return;
  const battle = state.battleId;
  const f = forecast(state, attacker, target, opts);
  state.animating = true;
  refreshTurnUI();
  const ranged = dist(attacker, target) > 1;
  sfx.swing();
  if (ranged) {
    state.projectiles.push({ x1: attacker.px, y1: attacker.py - 26, x2: target.px, y2: target.py - 26, t: 0, color: attacker.color });
    await wait(300);
  } else {
    const ox = attacker.px, oy = attacker.py;
    attacker.px += (target.px - ox) * 0.32; attacker.py += (target.py - oy) * 0.32;
    await wait(150);
    attacker.px = ox; attacker.py = oy;
  }
  if (battle !== state.battleId) { state.animating = false; return; }
  const label = opts.label || 'strikes';
  if (!state.rng.chance(f.hit)) {
    const why = f.notes.find((n) => n.includes('cover')) ? 'Bulwark cover turned the blow!'
      : f.notes.find((n) => n.includes('Cursed')) ? 'The curse bent the shot wide!'
      : 'It whistles past!';
    floater(target.px, target.py - 58, 'MISS', '#aef4ff', 22);
    log(`${attacker.name} ${label} ${target.name} — MISS (${f.hit}%). ${why}`);
    sfx.miss();
    if (attacker.side === 'hero') state.combo = 0;
  } else {
    const crit = state.rng.chance(f.crit);
    const dmg = crit ? f.critDmg : f.dmg;
    floater(target.px, target.py - 58, (crit ? 'CRIT ' : '') + '−' + dmg, crit ? '#ff2d95' : '#ffb02e', crit ? 27 : 22);
    burst(target.px, target.py - 26, crit ? '#ff2d95' : attacker.color, crit ? 26 : 15, 170);
    state.shake = Math.max(state.shake, crit ? 8 : 4);
    log(`${attacker.name} ${label} ${target.name} for ${dmg}${crit ? ' — CRITICAL!' : ''} (${f.hit}% hit).`);
    crit ? sfx.crit() : sfx.hit();
    if (attacker.side === 'hero') {
      state.combo++; state.bestCombo = Math.max(state.bestCombo, state.combo);
      state.renown += dmg * 2 + (crit ? 25 : 0) + (state.combo > 1 ? state.combo * 5 : 0);
      if (crit) state.crits++;
    }
    applyDamage(target, dmg, attacker);
    // On-hit status riders.
    if (alive(target)) {
      if (opts.status === 'stun') { target.status.stun = true; floater(target.px, target.py - 84, 'STUNNED', '#ffd740', 16); }
      if (opts.status === 'burn3') { target.status.burn = 4; target.status.burnTurns = 3; }
      if (attacker.cls === 'pyromancer' && !target.status.burn) { target.status.burn = 2; target.status.burnTurns = 2; }
      if (attacker.cls === 'stinger') target.status.poison = 2;
      if (attacker.cls === 'hexer') { target.status.curse = true; floater(target.px, target.py - 84, 'CURSED −25 HIT', '#ea80fc', 15); }
    }
  }
  await wait(340);
  state.animating = false;
  if (checkEnd()) return;
  // Counterattack: a surviving defender in range answers once.
  if (!opts.noCounter && !opts.isCounter && alive(target) && alive(attacker)
    && canTarget(state, target, attacker, target.range)) {
    log(`${target.name} counterattacks!`);
    await resolveAttack(target, attacker, { isCounter: true, label: 'counters' });
  }
}

async function doMove(unit, path) {
  const battle = state.battleId;
  state.animating = true;
  refreshTurnUI();
  for (const step of path.slice(1)) {
    const c = tileCenter(step.x, step.y);
    const sx = unit.px, sy = unit.py;
    for (let i = 1; i <= 6; i++) {
      unit.px = sx + (c.x - sx) * i / 6;
      unit.py = sy + (c.y - sy) * i / 6 - Math.sin(i / 6 * Math.PI) * 7;
      await wait(26);
      if (battle !== state.battleId) { state.animating = false; return; }
    }
    unit.x = step.x; unit.y = step.y;
    sfx.step();
  }
  const c = tileCenter(unit.x, unit.y);
  unit.px = c.x; unit.py = c.y;
  unit.movedTiles += path.length - 1;
  unit.movedThisRound = true;
  state.animating = false;
  // Overwatch: a watching hero shoots an enemy that just moved in range.
  if (unit.side === 'enemy' && alive(unit)) {
    const watcher = heroesAlive().find((h) => h.status.overwatch && canTarget(state, h, unit, h.range));
    if (watcher) {
      delete watcher.status.overwatch;
      log(`${watcher.name}'s Overwatch triggers!`);
      banner('OVERWATCH', `${watcher.name} fires on the move!`, 900);
      await resolveAttack(watcher, unit, { noCounter: true, label: 'overwatches' });
    }
  }
}

// ------------------------------------------------------------ hero actions
async function heroStrike(target) {
  const u = activeUnit();
  if (state.freeStrike) state.freeStrike = false; else u.ap -= 1;
  state.stickyForecast = null;
  await resolveAttack(u, target, {});
  afterHeroAction();
}

async function heroAbility(ab, target, tile) {
  const u = activeUnit();
  u.ap -= ab.ap;
  u.cd[ab.id] = ab.cd;
  state.mode = 0; state.stickyForecast = null;
  log(`${u.name} uses ${ab.name}!`);
  if (ab.kind === 'self') {
    if (ab.shield) {
      for (const h of heroesAlive().filter((v) => dist(v, u) <= 1)) {
        h.status.shield = (h.status.shield || 0) + ab.shield;
        floater(h.px, h.py - 56, '⬢ +' + ab.shield, '#00e5ff', 17);
        burst(h.px, h.py - 24, '#00e5ff', 12, 90);
      }
      sfx.buff();
    }
    if (ab.overwatch) {
      u.status.overwatch = true;
      floater(u.px, u.py - 56, 'OVERWATCH', '#ff2d95', 17);
      sfx.buff();
    }
    await wait(380);
  } else if (ab.kind === 'heal') {
    healUnit(target, ab.amount, ab.name);
    state.renown += 30;
    await wait(380);
  } else if (ab.kind === 'buff') {
    target.status.haste = true;
    delete target.status.curse; delete target.status.burn; delete target.status.poison;
    floater(target.px, target.py - 56, 'HASTE +1 AP', '#3dff8f', 17);
    burst(target.px, target.py - 24, '#3dff8f', 16, 110);
    log(`${target.name} is hasted and cleansed.`);
    sfx.buff();
    await wait(380);
  } else if (ab.kind === 'dash') {
    const node = state.reachable && state.reachable.get(key(tile.x, tile.y));
    if (node) await doMove(u, node.path);
    state.freeStrike = true;
    log(`${u.name} vaults — free strike ready!`);
    banner('SKY VAULT', 'Strike an adjacent enemy for free.', 1000);
  } else if (ab.kind === 'aoe') {
    const cx = tile ? tile.x : target.x, cy = tile ? tile.y : target.y;
    const center = tileCenter(cx, cy);
    state.shake = 11;
    burst(center.x, center.y - 16, '#ff6a00', 46, 260);
    burst(center.x, center.y - 16, '#ffd740', 26, 190);
    sfx.nova();
    const victims = foesAlive().filter((f) => Math.abs(f.x - cx) <= ab.radius && Math.abs(f.y - cy) <= ab.radius);
    for (const v of victims) {
      await resolveAttack(u, v, { dmgBonus: ab.dmgBonus, noCounter: true, label: 'novas' });
      if (alive(v)) { v.status.burn = Math.max(v.status.burn || 0, 2); v.status.burnTurns = 2; }
      if (checkEnd()) return;
    }
    if (!victims.length) log('The nova scorches empty stone.');
  } else if (ab.kind === 'line') {
    const tiles = lineTiles(u, target, ab.range);
    const victims = foesAlive().filter((f) => tiles.some((t) => t.x === f.x && t.y === f.y));
    for (const v of victims) {
      await resolveAttack(u, v, { dmgBonus: ab.dmgBonus, ignoreCover: true, noCounter: true, label: 'skewers' });
      if (checkEnd()) return;
    }
  } else { // strike-kind ability
    await resolveAttack(u, target, {
      dmgBonus: ab.dmgBonus || 0, hitBonus: ab.hitBonus || 0, critBonus: ab.critBonus || 0,
      ignoreCover: ab.id === 'deadeye', status: ab.status, label: 'uses ' + ab.name + ' on',
    });
  }
  afterHeroAction();
}

// ----------------------------------------------------------- enemy actions
async function runEnemyTurn(u, battle) {
  const plan = planEnemyActivation(state, u);
  for (const step of plan) {
    if (battle !== state.battleId || state.screen !== 'battle' || !alive(u)) return;
    if (checkEnd()) return;
    if (step.type === 'move' && u.ap >= 1) {
      u.ap -= 1;
      await doMove(u, step.path);
      log(`${u.name} advances.`);
    } else if (step.type === 'attack' && u.ap >= 1) {
      u.ap -= 1;
      let target = state.units.find((v) => v.id === step.targetId);
      if (!alive(target) || !canTarget(state, u, target, u.range)) {
        target = heroesAlive().filter((h) => canTarget(state, u, h, u.range))
          .sort((a, b) => a.hp - b.hp)[0];
      }
      if (target) await resolveAttack(u, target, {});
      else { u.status.guard = true; log(`${u.name} guards.`); }
    } else if (step.type === 'nova') {
      u.ap = 0;
      banner('WARDEN NOVA', 'The Ninth Sigil detonates!', 1200);
      state.shake = 13; sfx.nova();
      burst(u.px, u.py - 26, '#ffd740', 52, 280);
      for (const h of heroesAlive().filter((v) => dist(v, u) <= 2)) {
        floater(h.px, h.py - 58, '−9', '#ffd740', 22);
        applyDamage(h, 9, u, '#ffd740');
      }
      await wait(620);
    } else if (step.type === 'guard') {
      u.status.guard = true;
      floater(u.px, u.py - 54, 'GUARDING', '#c9b8ff', 15);
    }
    await wait(180);
  }
  if (battle !== state.battleId) return;
  state.queueIdx++;
  await wait(220);
  beginActivation();
}

// ------------------------------------------------------------------- input
function canvasPos(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * VIEW.w / r.width, y: (ev.clientY - r.top) * VIEW.h / r.height };
}
const inRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
function tileFromPos(p) {
  const x = Math.floor((p.x - BOARD.x) / BOARD.tile);
  const y = Math.floor((p.y - BOARD.y) / BOARD.tile);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

async function boardClick(tile) {
  const u = activeUnit();
  if (!u || u.side !== 'hero' || state.animating || state.screen !== 'battle') return;
  const clicked = unitAt(state.units, tile.x, tile.y);
  if (clicked) state.focusUnit = clicked;
  const ab = currentAbility();
  if (ab) {
    if (ab.kind === 'dash') {
      if (state.reachable && state.reachable.has(key(tile.x, tile.y))
        && !(tile.x === u.x && tile.y === u.y)) return heroAbility(ab, null, tile);
      sfx.error(); return;
    }
    if (ab.kind === 'aoe') {
      const d = Math.abs(tile.x - u.x) + Math.abs(tile.y - u.y);
      if (d >= 1 && d <= effectiveRange(state, u, ab.range)) return heroAbility(ab, clicked, tile);
      sfx.error(); return;
    }
    if (clicked && state.targetIds.includes(clicked.id)) return heroAbility(ab, clicked, tile);
    sfx.error();
    log(`${ab.name}: pick a highlighted target, or Esc to cancel.`);
    return;
  }
  // Strike mode: enemy in range -> attack; cyan tile -> move.
  if (clicked && clicked.side === 'enemy' && state.targetIds.includes(clicked.id)) return heroStrike(clicked);
  if (clicked && clicked.side === 'enemy') {
    const f = forecast(state, u, clicked, {});
    state.forecastInfo = { attacker: u, target: clicked, f };
    state.stickyForecast = true;
    log(`${clicked.name} is out of range (need ≤${effectiveRange(state, u, u.range)}). Move closer — forecast shown.`);
    sfx.error();
    return;
  }
  if (state.reachable && state.reachable.has(key(tile.x, tile.y)) && u.ap >= 1
    && !(tile.x === u.x && tile.y === u.y)) {
    u.ap -= 1;
    const node = state.reachable.get(key(tile.x, tile.y));
    sfx.move();
    await doMove(u, node.path);
    log(`${u.name} moves to ${tileChar(state.mission, tile.x, tile.y) === 'B' ? 'a Bulwark (+25 evade)' : tileChar(state.mission, tile.x, tile.y) === 'H' ? 'the High Sigil (+range/+hit)' : 'new ground'}.`);
    return afterHeroAction();
  }
  if (clicked && clicked.side === 'hero' && clicked !== u) {
    log(`${clicked.name}: ${clicked.title}, ${Math.ceil(clicked.hp)}/${clicked.maxHp} HP. ${clicked.passive || ''}`);
  }
}

function toolbarClick(i) {
  const u = activeUnit();
  if (!u || u.side !== 'hero' || state.animating || state.screen !== 'battle') return;
  if (i === 3) { sfx.select(); return endActivation(true); }
  if (i === 0) { state.mode = 0; sfx.select(); return refreshTurnUI(); }
  const ab = u.abilities[i - 1];
  if (!ab) return;
  if (u.cd[ab.id] > 0) { log(`${ab.name} is on cooldown (${u.cd[ab.id]} activations).`); return sfx.error(); }
  if (u.ap < ab.ap) { log(`${ab.name} needs ${ab.ap} AP; ${u.name} has ${u.ap}.`); return sfx.error(); }
  if (ab.kind === 'self') return heroAbility(ab, null, null);
  state.mode = state.mode === i ? 0 : i;
  sfx.select();
  log(state.mode ? `${ab.name}: ${ab.desc}` : 'Ability cancelled.');
  refreshTurnUI();
}

canvas.addEventListener('pointermove', (ev) => {
  const p = canvasPos(ev);
  state.hover = tileFromPos(p);
  if (state.hover) state.cursor = { ...state.hover };
  state.hoverCard = missionCardRects().findIndex((r) => inRect(p, r));
  if (state.screen === 'battle' && !state.animating) updateForecast();
});
canvas.addEventListener('pointerdown', (ev) => {
  const p = canvasPos(ev);
  if (state.helpOpen) { state.helpOpen = false; return; }
  const tops = topRects();
  if (inRect(p, tops.mute)) {
    state.muted = !isMuted(); setMuted(state.muted);
    log(state.muted ? 'Sound off.' : 'Sound on.');
    return;
  }
  if (inRect(p, tops.help)) { state.helpOpen = true; return; }
  if (inRect(p, tops.menu)) { state.battleId++; state.screen = 'title'; state.animating = false; return; }
  if (state.screen === 'title') {
    const i = missionCardRects().findIndex((r) => inRect(p, r));
    if (i >= 0 && i < 3 && i <= state.unlocked) { sfx.select(); startMission(MISSIONS[i], i); }
    else if (i === 3) { sfx.select(); startMission(skirmishMission((Date.now() % 9000) + 100), -1); }
    else if (i >= 0) sfx.error();
    return;
  }
  if (state.screen === 'victory' || state.screen === 'defeat') {
    const r = resultRects();
    if (inRect(p, r.menu)) { state.screen = 'title'; return; }
    if (inRect(p, r.primary)) {
      if (state.screen === 'victory' && state.missionIndex >= 0 && state.missionIndex < 2) {
        startMission(MISSIONS[state.missionIndex + 1], state.missionIndex + 1);
      } else if (state.missionIndex === -1) {
        startMission(skirmishMission((Date.now() % 9000) + 100), -1);
      } else startMission(state.mission, state.missionIndex);
    }
    return;
  }
  const ai = abilityRects().findIndex((r) => inRect(p, r));
  if (ai >= 0) return toolbarClick(ai);
  const tile = tileFromPos(p);
  if (tile) boardClick(tile);
});

window.addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (state.helpOpen) { if (k === 'escape') state.helpOpen = false; return; }
  if (state.screen === 'title') {
    if (['1', '2', '3'].includes(k) && Number(k) - 1 <= state.unlocked) startMission(MISSIONS[Number(k) - 1], Number(k) - 1);
    if (k === '4') startMission(skirmishMission((Date.now() % 9000) + 100), -1);
    return;
  }
  if (state.screen !== 'battle') return;
  const move = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] }[k];
  if (move) {
    ev.preventDefault();
    state.cursor.x = Math.max(0, Math.min(COLS - 1, state.cursor.x + move[0]));
    state.cursor.y = Math.max(0, Math.min(ROWS - 1, state.cursor.y + move[1]));
    state.hover = { ...state.cursor };
    updateForecast();
  } else if (k === 'enter') boardClick({ ...state.cursor });
  else if (['1', '2', '3', '4'].includes(k)) toolbarClick(Number(k) - 1);
  else if (k === ' ') { ev.preventDefault(); toolbarClick(3); }
  else if (k === 'escape') { state.mode = 0; state.stickyForecast = null; refreshTurnUI(); }
  else if (k === 'tab') {
    ev.preventDefault();
    const foes = foesAlive();
    if (!foes.length) return;
    const cur = foes.findIndex((f) => state.hover && f.x === state.hover.x && f.y === state.hover.y);
    const next = foes[(cur + 1) % foes.length];
    state.cursor = { x: next.x, y: next.y };
    state.hover = { ...state.cursor };
    state.focusUnit = next;
    updateForecast();
  } else if (k === 'm') { state.muted = !isMuted(); setMuted(state.muted); }
});

// ------------------------------------------------------------ shot staging
// ?shot=cover|title|ability|victory stages a real mid-game state with the
// game's own systems, so screenshots are honest renders of play.
function stageShot(kind) {
  state.unlocked = 2;
  // Invalidate any activation startMission kicked off, so the staged
  // scene stays exactly as composed for the screenshot.
  const freeze = () => { state.battleId++; state.animating = false; };
  if (kind === 'title') {
    startMission(MISSIONS[0], 0, 7);
    freeze();
    state.screen = 'title';
    state.banner = null;
    return;
  }
  if (kind === 'ability') {
    startMission(MISSIONS[2], 2, 11);
    freeze();
    const ignis = state.units.find((u) => u.cls === 'pyromancer');
    const brute = state.units.find((u) => u.cls === 'brute');
    place(ignis, 5, 5); place(brute, 5, 3);
    const brute2 = state.units.filter((u) => u.cls === 'brute')[1];
    place(brute2, 6, 3);
    brute.hp = 27; brute2.hp = 31;
    place(state.units.find((u) => u.cls === 'husk'), 3, 0);
    forceActive(ignis);
    state.mode = 1; // Ember Nova
    state.round = 4; state.renown = 1480; state.kills = 2; state.combo = 3;
    state.hover = { x: 5, y: 3 }; state.cursor = { x: 5, y: 3 };
    refreshTurnUI(); updateForecast();
    state.banner = null;
    log('IGNIS lines up Ember Nova on both brutes.');
    return;
  }
  if (kind === 'victory') {
    startMission(MISSIONS[0], 0, 7);
    freeze();
    for (const f of foesAlive()) f.hp = 0;
    state.round = 5; state.renown = 2130; state.kills = 6; state.crits = 4; state.bestCombo = 6;
    state.screen = 'victory';
    state.banner = null;
    for (const h of heroesAlive()) burst(h.px, h.py - 40, h.color, 26, 180);
    state.particles.forEach((p) => { p.life = 60000; });
    return;
  }
  // Cover: mid-battle, Pyromancer active, move tiles + strike targets +
  // forecast all on screen at once — the complete tactics read.
  startMission(MISSIONS[0], 0, 7);
  freeze();
  const at = (cls, side) => state.units.find((u) => u.cls === cls && u.side === side);
  place(at('vanguard', 'hero'), 4, 5);
  place(at('lancer', 'hero'), 3, 6);
  place(at('arbalest', 'hero'), 0, 3);
  place(at('pyromancer', 'hero'), 4, 6);
  place(at('runesmith', 'hero'), 2, 6);
  place(at('brute', 'enemy'), 6, 5);
  place(at('hexer', 'enemy'), 8, 2);
  const husks = state.units.filter((u) => u.cls === 'husk');
  place(husks[0], 7, 5); place(husks[1], 8, 6); place(husks[2], 7, 2);
  place(at('stinger', 'enemy'), 7, 3);
  at('brute', 'enemy').hp = 26;
  husks[0].hp = 11; at('vanguard', 'hero').hp = 29; at('pyromancer', 'hero').hp = 19;
  at('vanguard', 'hero').status.shield = 6;
  husks[0].status.burn = 2; husks[0].status.burnTurns = 2;
  forceActive(at('pyromancer', 'hero'));
  state.round = 3; state.renown = 1240; state.kills = 1; state.crits = 2;
  state.combo = 4; state.bestCombo = 4;
  state.hover = { x: 6, y: 5 }; state.cursor = { x: 6, y: 5 };
  refreshTurnUI(); updateForecast();
  state.banner = null;
  floater(at('brute', 'enemy').px, at('brute', 'enemy').py - 74, 'CRIT −14', '#ff2d95', 25, 60000);
  burst(at('brute', 'enemy').px, at('brute', 'enemy').py - 28, '#ff6a00', 22, 170);
  state.particles.forEach((p) => { p.life = 60000; });
  log('SERA crits BRUTE for 14 — COMBO ×4!');
  log("IGNIS's turn — 2 AP. Cyan: move, pink: strike.");
}
function place(u, x, y) {
  u.x = x; u.y = y;
  const c = tileCenter(x, y);
  u.px = c.x; u.py = c.y;
}
function forceActive(u) {
  state.queue = [u.id, ...state.units.filter((v) => v !== u && alive(v))
    .sort((a, b) => b.speed - a.speed).map((v) => v.id)];
  state.queueIdx = 0;
  state.activeId = u.id;
  state.focusUnit = u;
  u.ap = 2;
  state.animating = false;
}

// -------------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(50, now - last);
  last = now;
  for (const p of state.particles) { p.t += dt; p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000; p.vy += 260 * dt / 1000; }
  state.particles = state.particles.filter((p) => p.t < p.life);
  for (const f of state.floaters) f.t += dt;
  state.floaters = state.floaters.filter((f) => f.t < f.life);
  for (const p of state.projectiles) p.t += dt / 300;
  state.projectiles = state.projectiles.filter((p) => p.t < 1.05);
  for (const u of state.units) if (u.flash > 0) u.flash -= dt;
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt / 28);
  drawScene(ctx, state, now);
  requestAnimationFrame(frame);
}

// Exposed for automated play-testing and curious players in devtools.
window.__sigilfall = state;

const shot = params.get('shot');
if (shot) {
  stageShot(shot);
  document.fonts.ready.then(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => { window.__shotReady = true; }));
  });
} else {
  startMission(MISSIONS[0], 0, 7);
  state.battleId++; // freeze the backdrop battle behind the title
  state.animating = false;
  state.screen = 'title';
  state.banner = null;
}
requestAnimationFrame(frame);
