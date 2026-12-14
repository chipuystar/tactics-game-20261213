// SIGILFALL TACTICS — pure tactics rules: grid geometry, movement flood,
// line of sight, combat forecast and initiative. No rendering, no DOM:
// every function takes plain state and returns plain answers, so the AI
// and the forecast panel always agree with what actually happens.

import { COLS, ROWS, TERRAIN } from './data.js';

export const key = (x, y) => x + ',' + y;
export const inGrid = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const tileAt = (mission, x, y) => TERRAIN[mission.map[y][x]] || TERRAIN['.'];
export const tileChar = (mission, x, y) => mission.map[y][x];
export const alive = (u) => u && u.hp > 0;
export const unitAt = (units, x, y) => units.find((u) => alive(u) && u.x === x && u.y === y);

// Deterministic RNG so a seed always replays the same battle.
export function makeRng(seed) {
  let s = (seed >>> 0) || 987654321;
  return {
    next() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; },
    int(n) { return Math.floor(this.next() * n); },
    chance(pct) { return this.next() * 100 < pct; },
  };
}

// Dijkstra flood over terrain costs. Enemies block passage, allies may be
// passed through but not stopped on. Returns Map key -> {x,y,cost,path}.
export function reachableTiles(state, unit, budget) {
  const { mission, units } = state;
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inGrid(x, y)) continue;
      const t = tileAt(mission, x, y);
      if (t.moveCost >= 99) continue;
      const occ = unitAt(units, x, y);
      if (occ && occ.side !== unit.side) continue;
      const cost = cur.cost + t.moveCost;
      if (cost > budget) continue;
      const k = key(x, y);
      if (best.has(k) && best.get(k).cost <= cost) continue;
      const node = { x, y, cost, path: [...cur.path, { x, y }] };
      best.set(k, node);
      frontier.push(node);
    }
  }
  // Cannot end on an occupied tile (except staying put).
  for (const [k, node] of [...best]) {
    const occ = unitAt(units, node.x, node.y);
    if (occ && occ !== unit) best.delete(k);
  }
  return best;
}

// Bresenham line of sight: obsidian walls block, units do not.
export function hasLineOfSight(mission, a, b) {
  let x0 = a.x, y0 = a.y;
  const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1, sy = a.y < b.y ? 1 : -1;
  let err = dx - dy;
  for (let guard = 0; guard < 64; guard++) {
    if (x0 === b.x && y0 === b.y) return true;
    if (!(x0 === a.x && y0 === a.y) && tileChar(mission, x0, y0) === '#') return false;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
  return true;
}

export function effectiveRange(state, unit, baseRange) {
  const high = tileChar(state.mission, unit.x, unit.y) === 'H';
  return baseRange + (high && baseRange > 1 ? 1 : 0);
}

export function canTarget(state, attacker, target, baseRange) {
  if (!alive(attacker) || !alive(target)) return false;
  const d = dist(attacker, target);
  if (d < 1 || d > effectiveRange(state, attacker, baseRange)) return false;
  return hasLineOfSight(state.mission, attacker, target);
}

// The one source of truth for a shot: the forecast panel prints this,
// resolveAttack rolls against it, and the AI scores with it.
export function forecast(state, attacker, target, opts = {}) {
  const notes = [];
  let hit = attacker.hit + (opts.hitBonus || 0);
  let dmg = attacker.dmg + (opts.dmgBonus || 0);
  let crit = attacker.crit + (opts.critBonus || 0);

  if (tileChar(state.mission, attacker.x, attacker.y) === 'H') {
    hit += 15; dmg += 2; notes.push('High Sigil +15 hit, +2 dmg');
  }
  const cover = tileAt(state.mission, target.x, target.y).evade;
  if (cover && !opts.ignoreCover) { hit -= cover; notes.push('Bulwark cover −' + cover + ' hit'); }
  if (cover && opts.ignoreCover) notes.push('Ignores Bulwark cover');
  if (attacker.status.curse) { hit -= 25; notes.push('Cursed −25 hit'); }
  if (attacker.cls === 'arbalest' && !target.movedThisRound) {
    hit += 10; notes.push('Dead Ground +10 hit (target unmoved)');
  }
  if (attacker.cls === 'lancer' && (attacker.movedTiles || 0) >= 3) {
    dmg += 2; notes.push('Momentum +2 dmg');
  }
  if (target.status.guard) { dmg -= 3; notes.push('Guarding −3 dmg'); }
  // Vanguard aura: an adjacent allied vanguard soaks 2 for the target.
  const aura = state.units.some((u) => alive(u) && u !== target && u.side === target.side
    && u.cls === 'vanguard' && dist(u, target) === 1);
  if (aura) { dmg -= 2; notes.push('Bulwark Aura −2 dmg'); }
  dmg = Math.max(1, dmg - (target.armor || 0));
  if (target.armor) notes.push('Armor −' + target.armor + ' dmg');

  hit = Math.max(5, Math.min(100, hit));
  crit = Math.max(0, Math.min(90, crit));
  const critDmg = Math.round(dmg * 1.6);
  const expected = (hit / 100) * (dmg + (crit / 100) * (critDmg - dmg));
  const lethal = dmg >= target.hp + (target.status.shield || 0);

  // Counterattack preview: defender strikes back if it survives in range.
  let counter = null;
  if (!opts.noCounter && canTarget(state, target, attacker, target.range)) {
    counter = { hit: Math.max(5, Math.min(100, target.hit - (tileAt(state.mission, attacker.x, attacker.y).evade || 0))), dmg: Math.max(1, target.dmg - (attacker.armor || 0)) };
  }
  return { hit, dmg, crit, critDmg, expected, lethal, notes, counter };
}

// Initiative: speed decides, a seeded tiebreak keeps it lively, and the
// ribbon in the HUD shows exactly this order.
export function buildQueue(units, rng) {
  return units.filter(alive)
    .map((u) => ({ u, roll: u.speed * 10 + rng.int(9) }))
    .sort((a, b) => b.roll - a.roll)
    .map((e) => e.u.id);
}

export function tilesInRadius(cx, cy, radius) {
  const out = [];
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (inGrid(x, y)) out.push({ x, y });
    }
  }
  return out;
}

// Straight-line tiles from attacker through target, up to maxLen steps.
export function lineTiles(attacker, target, maxLen) {
  const dx = Math.sign(target.x - attacker.x);
  const dy = Math.sign(target.y - attacker.y);
  if (dx !== 0 && dy !== 0) return [{ x: target.x, y: target.y }];
  const out = [];
  for (let i = 1; i <= maxLen; i++) {
    const x = attacker.x + dx * i, y = attacker.y + dy * i;
    if (!inGrid(x, y)) break;
    out.push({ x, y });
  }
  return out;
}
