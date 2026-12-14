// SIGILFALL TACTICS — enemy brain. It scores every reachable tile paired
// with every shot from that tile using the same forecast() the player sees,
// so enemies play by readable rules: focus the wounded, take cover, hold
// the High Sigil, never stand in a vent for free.

import { alive, canTarget, dist, forecast, reachableTiles, tileChar } from './rules.js';

function tileScore(state, unit, x, y) {
  const c = tileChar(state.mission, x, y);
  let s = 0;
  if (c === 'B') s += 7;          // bulwark cover
  if (c === 'H') s += 6;          // high sigil
  if (c === 'S') s += unit.hp < unit.maxHp * 0.6 ? 9 : 2;
  if (c === 'V') s -= 14;         // ember vent burns
  // Exposure: heroes who could shoot this tile next activation.
  const heroes = state.units.filter((u) => alive(u) && u.side === 'hero');
  for (const h of heroes) {
    const d = Math.abs(h.x - x) + Math.abs(h.y - y);
    if (d <= h.range + h.move) s -= 1.6;
    if (d === 1 && h.dmg >= 9) s -= 2;
  }
  return s;
}

function shotScore(state, unit, target) {
  const f = forecast(state, unit, target, { noCounter: false });
  let s = f.expected * 2.2;
  if (f.lethal) s += 34;                                   // secure the kill
  s += (1 - target.hp / target.maxHp) * 12;                // focus the wounded
  if (target.cls === 'runesmith') s += 6;                  // kill the healer
  if (target.cls === 'pyromancer') s += 4;
  if (f.counter) s -= f.counter.dmg * (f.counter.hit / 100) * 0.9;
  if (unit.cls === 'hexer' && !target.status.curse) s += 9;
  if (unit.cls === 'stinger' && !target.status.poison) s += 5;
  return s;
}

// Returns a plan: [{type:'move',path},{type:'attack',targetId},...]
export function planEnemyActivation(state, unit) {
  const heroes = state.units.filter((u) => alive(u) && u.side === 'hero');
  if (!heroes.length) return [{ type: 'wait' }];
  const home = { x: unit.x, y: unit.y };
  const reach = reachableTiles(state, unit, unit.move + (unit.status.haste ? 2 : 0));

  // Warden nova: if two or more heroes crowd it, detonate instead.
  if (unit.cls === 'warden' && unit.hp <= unit.maxHp / 2) {
    const near = heroes.filter((h) => dist(h, unit) <= 2);
    if (near.length >= 2) return [{ type: 'nova' }, { type: 'wait' }];
  }

  let best = null;
  for (const node of reach.values()) {
    unit.x = node.x; unit.y = node.y;
    const moved = node.x !== home.x || node.y !== home.y;
    for (const target of heroes) {
      if (!canTarget(state, unit, target, unit.range)) continue;
      const score = shotScore(state, unit, target) + tileScore(state, unit, node.x, node.y)
        - node.cost * 0.35;
      if (!best || score > best.score) best = { score, node, target, moved };
    }
  }
  unit.x = home.x; unit.y = home.y;

  const plan = [];
  let ap = unit.ap;
  if (best && best.score > 4) {
    if (best.moved) { plan.push({ type: 'move', path: best.node.path }); ap -= 1; }
    plan.push({ type: 'attack', targetId: best.target.id });
    ap -= 1;
    // Second action: shoot again from the same tile if someone is in range.
    if (ap > 0) {
      const fx = best.node.x, fy = best.node.y;
      unit.x = fx; unit.y = fy;
      let second = null;
      for (const target of heroes) {
        if (!canTarget(state, unit, target, unit.range)) continue;
        const s = shotScore(state, unit, target);
        if (!second || s > second.s) second = { s, target };
      }
      unit.x = home.x; unit.y = home.y;
      if (second && second.s > 5) plan.push({ type: 'attack', targetId: second.target.id });
      else plan.push({ type: 'guard' });
    }
    return plan;
  }

  // No shot available: advance to the best staging tile, then guard.
  let stage = null;
  for (const node of reach.values()) {
    const nearest = Math.min(...heroes.map((h) => Math.abs(h.x - node.x) + Math.abs(h.y - node.y)));
    const score = -nearest * 3 + tileScore(state, unit, node.x, node.y) - node.cost * 0.2
      + (nearest <= unit.range + unit.move ? 4 : 0);
    if (!stage || score > stage.score) stage = { score, node };
  }
  if (stage && (stage.node.x !== home.x || stage.node.y !== home.y)) {
    plan.push({ type: 'move', path: stage.node.path });
  }
  plan.push({ type: 'guard' });
  return plan;
}
