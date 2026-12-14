// SIGILFALL TACTICS — canvas renderer. Draws the whole frame from plain
// state each tick: neon board, unit silhouettes per class, move/range
// overlays that never hide the grid, turn-order ribbon, forecast panel,
// ability toolbar, title and results screens.

import { COLS, ROWS, TERRAIN, MISSIONS } from './data.js';
import { alive, dist, key, tileChar } from './rules.js';

export const VIEW = { w: 1280, h: 720 };
export const BOARD = { x: 26, y: 86, tile: 62 };
export const tileCenter = (x, y) => ({
  x: BOARD.x + x * BOARD.tile + BOARD.tile / 2,
  y: BOARD.y + y * BOARD.tile + BOARD.tile / 2,
});
export const abilityRects = () => [0, 1, 2, 3].map((i) => ({ x: 26 + i * 172, y: 598, w: 162, h: 100 }));
export const topRects = () => ({
  menu: { x: 1112, y: 12, w: 74, h: 36 },
  help: { x: 1194, y: 12, w: 36, h: 36 },
  mute: { x: 1236, y: 12, w: 36, h: 36 },
});
export const missionCardRects = () => [0, 1, 2, 3].map((i) => ({ x: 26 + i * 308, y: 336, w: 292, h: 196 }));
export const resultRects = () => ({
  primary: { x: 440, y: 520, w: 190, h: 54 },
  menu: { x: 650, y: 520, w: 190, h: 54 },
});

const F = {
  title: (s) => `${s}px Bungee, "Chakra Petch", sans-serif`,
  hud: (s) => `700 ${s}px "Chakra Petch", sans-serif`,
  body: (s) => `600 ${s}px "Chakra Petch", sans-serif`,
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(ctx, x, y, w, h, fill = 'rgba(13,16,44,.92)', stroke = '#3d2a7a') {
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke();
}
function txt(ctx, s, x, y, font, color = '#e8ecff', align = 'left') {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, y);
}
function wrap(ctx, s, x, y, maxW, lineH, font, color) {
  ctx.font = font;
  const words = String(s).split(' ');
  let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) {
      txt(ctx, line, x, yy, font, color); line = w; yy += lineH;
    } else line = line ? line + ' ' + w : w;
  }
  if (line) txt(ctx, line, x, yy, font, color);
  return yy + lineH;
}
const glow = (ctx, color, blur, fn) => { ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = blur; fn(); ctx.restore(); };

function drawBackdrop(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, '#171038'); g.addColorStop(0.55, '#0a0d2a'); g.addColorStop(1, '#05060f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Drifting ember motes + a huge faint sigil ring behind the board.
  ctx.save();
  ctx.strokeStyle = 'rgba(255,45,149,.13)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(367, 334, 300 + Math.sin(t / 1600) * 6, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,229,255,.10)';
  ctx.beginPath(); ctx.arc(367, 334, 252, t / 9000, t / 9000 + Math.PI * 1.4); ctx.stroke();
  for (let i = 0; i < 46; i++) {
    const x = (i * 173 + Math.sin(t / 1400 + i) * 18) % VIEW.w;
    const y = (i * 97 + t / 46 * (1 + (i % 3) * 0.4)) % VIEW.h;
    ctx.fillStyle = i % 3 ? 'rgba(255,176,46,.35)' : 'rgba(0,229,255,.4)';
    ctx.beginPath(); ctx.arc(x, VIEW.h - y, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawTile(ctx, state, x, y, t) {
  const px = BOARD.x + x * BOARD.tile, py = BOARD.y + y * BOARD.tile, s = BOARD.tile;
  const c = tileChar(state.mission, x, y);
  const checker = (x + y) % 2 === 0;
  const base = c === 'V' ? '#33100d' : c === 'S' ? '#0a2e33' : c === 'H' ? '#2e2410'
    : checker ? '#181c46' : '#12153a';
  ctx.fillStyle = base;
  ctx.fillRect(px + 1, py + 1, s - 2, s - 2);
  ctx.strokeStyle = 'rgba(0,229,255,.20)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 1.5, py + 1.5, s - 3, s - 3);
  const cx = px + s / 2, cy = py + s / 2;
  if (c === '#') {
    const g = ctx.createLinearGradient(px, py, px, py + s);
    g.addColorStop(0, '#4a3a8f'); g.addColorStop(1, '#1c1445');
    ctx.fillStyle = g; rr(ctx, px + 5, py + 3, s - 10, s - 8, 7); ctx.fill();
    ctx.strokeStyle = '#8f7bff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(px + 10, py + 8, s - 20, 7);
    txt(ctx, '◆', cx, cy + 8, F.title(20), '#c9b8ff', 'center');
  } else if (c === 'B') {
    glow(ctx, '#00e5ff', 12, () => {
      ctx.fillStyle = '#0b3d4d'; rr(ctx, px + 7, py + s - 20, s - 14, 13, 5); ctx.fill();
      ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 2.5; ctx.stroke();
    });
    txt(ctx, '⬢', cx, py + 22, F.hud(15), 'rgba(0,229,255,.85)', 'center');
  } else if (c === 'H') {
    glow(ctx, '#ffb02e', 14, () => {
      ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, cy, 19, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, 12, t / 700, t / 700 + Math.PI * 1.5); ctx.stroke();
    });
    txt(ctx, '▲', cx, cy + 6, F.hud(16), '#ffd740', 'center');
  } else if (c === 'V') {
    const flick = 0.7 + Math.sin(t / 130 + x * 2 + y) * 0.3;
    glow(ctx, '#ff6a00', 16 * flick, () => {
      ctx.fillStyle = `rgba(255,106,0,${0.75 * flick})`;
      ctx.beginPath();
      ctx.moveTo(cx, py + 12); ctx.quadraticCurveTo(cx + 13, cy + 4, cx + 6, py + s - 12);
      ctx.quadraticCurveTo(cx, py + s - 6, cx - 6, py + s - 12);
      ctx.quadraticCurveTo(cx - 13, cy + 4, cx, py + 12); ctx.fill();
    });
    txt(ctx, 'VENT −3', cx, py + s - 5, F.hud(9), '#ffab7a', 'center');
  } else if (c === 'S') {
    glow(ctx, '#3dff8f', 13, () => {
      ctx.strokeStyle = '#3dff8f'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.stroke();
    });
    txt(ctx, '♥', cx, cy + 7, F.hud(19), '#8affc1', 'center');
  } else if ((x * 7 + y * 13) % 9 === 0) {
    txt(ctx, '✦', cx, cy + 5, F.body(12), 'rgba(143,151,201,.35)', 'center');
  }
}

function drawOverlays(ctx, state, t) {
  const active = state.units.find((u) => u.id === state.activeId);
  // Reachable move tiles (cyan) — translucent so terrain stays readable.
  if (state.reachable && active && active.side === 'hero' && !state.animating) {
    for (const node of state.reachable.values()) {
      if (node.x === active.x && node.y === active.y) continue;
      const px = BOARD.x + node.x * BOARD.tile, py = BOARD.y + node.y * BOARD.tile;
      ctx.fillStyle = 'rgba(0,229,255,.42)';
      ctx.fillRect(px + 3, py + 3, BOARD.tile - 6, BOARD.tile - 6);
      ctx.strokeStyle = 'rgba(0,229,255,.95)'; ctx.lineWidth = 2.2;
      ctx.strokeRect(px + 3.5, py + 3.5, BOARD.tile - 7, BOARD.tile - 7);
      ctx.fillStyle = '#aef4ff';
      ctx.beginPath(); ctx.arc(px + BOARD.tile / 2, py + BOARD.tile / 2, 3, 0, Math.PI * 2); ctx.fill();
    }
    // Path preview to the hovered tile.
    const hov = state.hover;
    if (hov && state.reachable.has(key(hov.x, hov.y))) {
      const path = state.reachable.get(key(hov.x, hov.y)).path;
      ctx.save(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -t / 40; ctx.beginPath();
      path.forEach((p, i) => { const c = tileCenter(p.x, p.y); i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y); });
      ctx.stroke(); ctx.restore();
    }
  }
  // Attackable enemies (pink) / healable allies (green) for current mode.
  if (state.targetIds && !state.animating) {
    for (const id of state.targetIds) {
      const u = state.units.find((v) => v.id === id);
      if (!alive(u)) continue;
      const px = BOARD.x + u.x * BOARD.tile, py = BOARD.y + u.y * BOARD.tile;
      const col = u.side === 'enemy' ? '#ff2d95' : '#3dff8f';
      const pulse = 2 + Math.sin(t / 180) * 1.2;
      glow(ctx, col, 13, () => {
        ctx.strokeStyle = col; ctx.lineWidth = 3;
        rr(ctx, px + 2 - pulse / 2, py + 2 - pulse / 2, BOARD.tile - 4 + pulse, BOARD.tile - 4 + pulse, 9);
        ctx.stroke();
      });
      txt(ctx, u.side === 'enemy' ? '◎' : '♥', px + BOARD.tile - 11, py + 17, F.hud(16), col, 'center');
    }
  }
  // AoE / line preview around the hovered tile.
  if (state.previewTiles && state.previewTiles.length) {
    for (const p of state.previewTiles) {
      const px = BOARD.x + p.x * BOARD.tile, py = BOARD.y + p.y * BOARD.tile;
      ctx.fillStyle = 'rgba(255,106,0,.48)';
      ctx.fillRect(px + 2, py + 2, BOARD.tile - 4, BOARD.tile - 4);
      ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 3;
      ctx.strokeRect(px + 2.5, py + 2.5, BOARD.tile - 5, BOARD.tile - 5);
    }
  }
  // Keyboard cursor.
  if (state.cursor) {
    const px = BOARD.x + state.cursor.x * BOARD.tile, py = BOARD.y + state.cursor.y * BOARD.tile;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
    const L = 13;
    for (const [cx, cy, sx, sy] of [[px, py, 1, 1], [px + BOARD.tile, py, -1, 1], [px, py + BOARD.tile, 1, -1], [px + BOARD.tile, py + BOARD.tile, -1, -1]]) {
      ctx.beginPath(); ctx.moveTo(cx + sx * L, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * L); ctx.stroke();
    }
  }
}

const STATUS_ICONS = { stun: ['✸', '#ffd740'], burn: ['♨', '#ff6a00'], poison: ['☣', '#c6ff00'], curse: ['☾', '#ea80fc'], shield: ['⬢', '#00e5ff'], haste: ['»', '#3dff8f'], guard: ['▣', '#e8ecff'], overwatch: ['◉', '#ff2d95'] };

function drawUnit(ctx, state, u, t) {
  const c = tileCenter(u.x, u.y);
  const dx = (u.px ?? c.x), dy = (u.py ?? c.y);
  const bob = Math.sin(t / 420 + u.id * 1.7) * 2;
  const isActive = u.id === state.activeId;
  const scale = u.cls === 'warden' || u.cls === 'brute' ? 1.18 : 1;
  ctx.save();
  ctx.translate(dx, dy);
  // Pedestal disc: gold for the active unit, side colour otherwise.
  glow(ctx, isActive ? '#ffd740' : u.color, isActive ? 20 : 9, () => {
    ctx.fillStyle = 'rgba(5,6,20,.88)';
    ctx.beginPath(); ctx.ellipse(0, 22, 24 * scale, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = isActive ? '#ffd740' : u.color; ctx.lineWidth = isActive ? 3.5 : 2.4; ctx.stroke();
  });
  if (isActive) {
    ctx.strokeStyle = 'rgba(255,215,64,.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 22, 29 + Math.sin(t / 200) * 3, 12, 0, 0, Math.PI * 2); ctx.stroke();
    txt(ctx, '▼', 0, -46 + Math.sin(t / 220) * 3, F.hud(15), '#ffd740', 'center');
  }
  ctx.translate(0, bob);
  ctx.scale(scale, scale);
  if (u.flash > 0) ctx.globalAlpha = 0.55 + Math.sin(t / 30) * 0.4;
  const body = u.flash > 0 ? '#ffffff' : u.color;
  // Cloak / body silhouette per class — distinct shapes read at a glance.
  ctx.fillStyle = u.dark;
  ctx.beginPath();
  ctx.moveTo(-16, 20); ctx.quadraticCurveTo(-19, -6, -9, -17);
  ctx.lineTo(9, -17); ctx.quadraticCurveTo(19, -6, 16, 20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-13, 19); ctx.quadraticCurveTo(-15, -4, -7, -15);
  ctx.lineTo(7, -15); ctx.quadraticCurveTo(15, -4, 13, 19); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(5,6,20,.55)'; ctx.fillRect(-13, 8, 26, 5);
  txt(ctx, u.glyph, 0, 4, F.hud(13), 'rgba(5,6,20,.75)', 'center');
  // Head + eyes.
  ctx.fillStyle = '#ffe3c2';
  ctx.beginPath(); ctx.arc(0, -21, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(0, -24, 8.5, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#14102e';
  ctx.beginPath(); ctx.arc(-3, -21, 1.5, 0, Math.PI * 2); ctx.arc(3, -21, 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.dark; ctx.lineWidth = 3; ctx.lineCap = 'round';
  if (u.cls === 'vanguard') {           // tower shield + plume
    ctx.fillStyle = '#ffb02e'; rr(ctx, 7, -14, 15, 30, 6); ctx.fill();
    ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 2; ctx.stroke();
    txt(ctx, '◆', 14.5, 4, F.hud(14), '#5c3700', 'center');
    ctx.strokeStyle = '#ff2d95'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, -29); ctx.quadraticCurveTo(7, -38, 13, -34); ctx.stroke();
  } else if (u.cls === 'lancer') {      // long diagonal spear
    ctx.strokeStyle = '#aef4ff'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(-15, 16); ctx.lineTo(19, -30); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(19, -34); ctx.lineTo(24, -24); ctx.lineTo(14, -25); ctx.closePath(); ctx.fill();
  } else if (u.cls === 'arbalest') {    // crossbow
    ctx.strokeStyle = '#5c3700'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(4, -4); ctx.lineTo(20, -4); ctx.stroke();
    ctx.strokeStyle = '#ff2d95'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(20, -4, 10, -1.2, 1.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(20, -14); ctx.lineTo(20, 6); ctx.stroke();
  } else if (u.cls === 'pyromancer') {  // hood + flame orb
    ctx.fillStyle = '#ff6a00';
    ctx.beginPath(); ctx.moveTo(-10, -18); ctx.quadraticCurveTo(0, -40, 10, -18); ctx.quadraticCurveTo(0, -25, -10, -18); ctx.fill();
    glow(ctx, '#ff6a00', 16, () => {
      ctx.fillStyle = '#ffd740'; ctx.beginPath(); ctx.arc(16, -10 + Math.sin(t / 160) * 2, 6, 0, Math.PI * 2); ctx.fill();
    });
  } else if (u.cls === 'runesmith') {   // staff with moon
    ctx.strokeStyle = '#0c5c33'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(14, 18); ctx.lineTo(14, -26); ctx.stroke();
    glow(ctx, '#3dff8f', 12, () => txt(ctx, '☾', 14, -27, F.hud(17), '#8affc1', 'center'));
  } else if (u.cls === 'brute' || u.cls === 'warden') {  // horns / crown
    ctx.strokeStyle = u.color; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-8, -27); ctx.quadraticCurveTo(-17, -34, -15, -42); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, -27); ctx.quadraticCurveTo(17, -34, 15, -42); ctx.stroke();
    if (u.cls === 'warden') txt(ctx, '♛', 0, -36, F.hud(19), '#ffd740', 'center');
  } else if (u.cls === 'hexer') {       // tall hat
    ctx.fillStyle = '#57156b';
    ctx.beginPath(); ctx.moveTo(-11, -25); ctx.lineTo(2, -46); ctx.lineTo(11, -25); ctx.closePath(); ctx.fill();
    txt(ctx, '☾', 1, -28, F.hud(12), '#ea80fc', 'center');
  } else if (u.cls === 'stinger') {     // venom tail
    ctx.strokeStyle = '#c6ff00'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(-11, 12); ctx.quadraticCurveTo(-24, 2, -18, -16); ctx.stroke();
    ctx.fillStyle = '#c6ff00';
    ctx.beginPath(); ctx.moveTo(-18, -22); ctx.lineTo(-12, -12); ctx.lineTo(-23, -12); ctx.closePath(); ctx.fill();
  } else {                              // husk horns
    ctx.strokeStyle = '#b388ff'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(-7, -27); ctx.lineTo(-13, -36); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(7, -27); ctx.lineTo(13, -36); ctx.stroke();
  }
  ctx.restore();
  // Name, HP bar, AP pips, status chips (unscaled, above/below pedestal).
  txt(ctx, u.name, dx, dy + 40, F.hud(10), u.side === 'hero' ? '#dfe6ff' : '#e3c8ff', 'center');
  const bw = 46, bx = dx - bw / 2, by = dy + 27;
  ctx.fillStyle = 'rgba(0,0,0,.72)'; rr(ctx, bx - 1, by - 1, bw + 2, 8, 3); ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#3dff8f' : frac > 0.25 ? '#ffb02e' : '#ff5252';
  if (u.side === 'enemy') ctx.fillStyle = frac > 0.5 ? '#ff2d95' : '#ff5252';
  rr(ctx, bx, by, bw * frac, 6, 3); ctx.fill();
  if (u.status.shield) { ctx.fillStyle = '#00e5ff'; rr(ctx, bx, by, Math.min(bw, bw * u.status.shield / u.maxHp), 2.5, 2); ctx.fill(); }
  txt(ctx, `${Math.ceil(u.hp)}`, dx + bw / 2 + 4, by + 7, F.hud(10), '#ffffff');
  if (isActive) {
    for (let i = 0; i < Math.max(2, u.ap); i++) {
      ctx.fillStyle = i < u.ap ? '#ffd740' : 'rgba(255,255,255,.22)';
      ctx.beginPath(); ctx.arc(dx - 10 + i * 11, dy - 52, 4.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  const chips = Object.keys(STATUS_ICONS).filter((k) => u.status[k]);
  chips.forEach((k, i) => {
    const [icon, col] = STATUS_ICONS[k];
    txt(ctx, icon, dx - (chips.length - 1) * 8 + i * 16, dy - 38, F.hud(13), col, 'center');
  });
}

function drawTopBar(ctx, state, t) {
  panel(ctx, 16, 8, 1248, 66, 'rgba(10,12,38,.94)');
  glow(ctx, '#ff2d95', 12, () => txt(ctx, 'SIGILFALL', 30, 40, F.title(25), '#ffffff'));
  txt(ctx, 'TACTICS', 30, 62, F.hud(13), '#00e5ff');
  txt(ctx, state.mission.name, 218, 34, F.hud(15), '#ffd740');
  txt(ctx, `ROUND ${state.round}`, 218, 58, F.title(17), '#ffffff');
  const foes = state.units.filter((u) => u.side === 'enemy' && alive(u)).length;
  const heroes = state.units.filter((u) => u.side === 'hero' && alive(u)).length;
  txt(ctx, `BANNERS ${heroes}/5 · FOES ${foes}`, 330, 58, F.hud(13), foes ? '#ff8fc7' : '#3dff8f');
  // Turn-order ribbon: next activations, active first and enlarged.
  txt(ctx, 'TURN ORDER', 690, 26, F.hud(11), '#8f97c9', 'center');
  const order = [];
  for (let i = 0; i < state.queue.length && order.length < 9; i++) {
    const u = state.units.find((v) => v.id === state.queue[(state.queueIdx + i) % state.queue.length]);
    if (alive(u)) order.push(u);
  }
  order.forEach((u, i) => {
    const x = 500 + i * 48, y = 52, r = i === 0 ? 19 : 15;
    glow(ctx, i === 0 ? '#ffd740' : u.color, i === 0 ? 16 : 6, () => {
      ctx.fillStyle = u.dark; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = i === 0 ? '#ffd740' : u.color; ctx.lineWidth = i === 0 ? 3.5 : 2; ctx.stroke();
    });
    txt(ctx, u.glyph, x, y + 6, F.hud(i === 0 ? 17 : 14), '#ffffff', 'center');
    ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(x - 13, y + r + 2, 26, 4);
    ctx.fillStyle = u.side === 'hero' ? '#3dff8f' : '#ff2d95';
    ctx.fillRect(x - 13, y + r + 2, 26 * Math.max(0, u.hp / u.maxHp), 4);
    if (i === 0) txt(ctx, u.name, x, y - r - 4, F.hud(10), '#ffd740', 'center');
  });
  txt(ctx, 'RENOWN', 1006, 28, F.hud(11), '#8f97c9', 'center');
  glow(ctx, '#ffb02e', 10, () => txt(ctx, String(state.renown), 1006, 60, F.title(26), '#ffb02e', 'center'));
  const rects = topRects();
  for (const [k, label] of [['menu', 'MENU'], ['help', '?'], ['mute', state.muted ? '✕' : '♪']]) {
    const r = rects[k];
    panel(ctx, r.x, r.y, r.w, r.h, 'rgba(30,24,80,.95)', '#5a44b8');
    txt(ctx, label, r.x + r.w / 2, r.y + 24, F.hud(14), '#dfe6ff', 'center');
  }
}

function drawSidePanel(ctx, state, t) {
  const x = 724, w = 530;
  panel(ctx, x, 86, w, 496);
  txt(ctx, '◈ OBJECTIVE', x + 18, 114, F.hud(14), '#ffd740');
  wrap(ctx, state.mission.objective, x + 18, 136, w - 36, 19, F.body(14), '#dfe6ff');
  const active = state.units.find((u) => u.id === state.activeId);
  const focus = state.focusUnit && alive(state.focusUnit) ? state.focusUnit : active;
  if (focus) {
    const y = 176;
    panel(ctx, x + 14, y, w - 28, 118, 'rgba(20,18,58,.96)', focus.color);
    glow(ctx, focus.color, 14, () => {
      ctx.fillStyle = focus.dark; ctx.beginPath(); ctx.arc(x + 58, y + 52, 34, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = focus.color; ctx.lineWidth = 3; ctx.stroke();
    });
    txt(ctx, focus.glyph, x + 58, y + 64, F.title(32), '#ffffff', 'center');
    txt(ctx, focus.name, x + 106, y + 34, F.title(22), '#ffffff');
    txt(ctx, focus.title.toUpperCase() + (focus.side === 'enemy' ? '  ·  ENEMY' : '  ·  BANNER'), x + 106, y + 56, F.hud(13), focus.color);
    // HP bar with numbers.
    ctx.fillStyle = 'rgba(0,0,0,.7)'; rr(ctx, x + 106, y + 66, 250, 16, 5); ctx.fill();
    const frac = Math.max(0, focus.hp / focus.maxHp);
    ctx.fillStyle = focus.side === 'hero' ? '#3dff8f' : '#ff2d95';
    rr(ctx, x + 107, y + 67, 248 * frac, 14, 5); ctx.fill();
    txt(ctx, `${Math.ceil(focus.hp)} / ${focus.maxHp} HP${focus.status.shield ? '  +⬢' + focus.status.shield : ''}`, x + 368, y + 79, F.hud(14), '#ffffff');
    txt(ctx, `AP ${focus.ap}   MOVE ${focus.move}   RANGE ${focus.range}   DMG ${focus.dmg}   ARMOR ${focus.armor}`, x + 106, y + 104, F.hud(14), '#dfe6ff');
    if (focus.passive) wrap(ctx, focus.passive, x + 18, y + 140, w - 36, 17, F.body(13), '#aef4ff');
    else if (focus.blurb) wrap(ctx, focus.blurb, x + 18, y + 140, w - 36, 17, F.body(13), '#ffb3d9');
  }
  // Forecast — the heart of the tactics feel.
  const fc = state.forecastInfo;
  const fy = 356;
  if (fc && alive(fc.target)) {
    const f = fc.f;
    panel(ctx, x + 14, fy, w - 28, 150, 'rgba(52,8,38,.96)', '#ff2d95');
    txt(ctx, '◎ FORECAST', x + 30, fy + 28, F.hud(15), '#ff8fc7');
    txt(ctx, `${fc.attacker.name} → ${fc.target.name}`, x + w - 30, fy + 28, F.hud(15), '#ffffff', 'right');
    const cols = [['HIT', f.hit + '%', '#00e5ff'], ['DAMAGE', String(f.dmg), '#ffb02e'], ['CRIT', f.crit + '% · ' + f.critDmg, '#ff2d95']];
    cols.forEach(([label, val, col], i) => {
      const cx = x + 96 + i * 168;
      txt(ctx, label, cx, fy + 56, F.hud(12), '#8f97c9', 'center');
      glow(ctx, col, 10, () => txt(ctx, val, cx, fy + 92, F.title(30), col, 'center'));
    });
    let note = f.notes.join('   ·   ') || 'Clean shot. No modifiers.';
    if (f.lethal) note = '☠ LETHAL — this kills.   ' + note;
    if (f.counter) note += `   Counter: ${f.counter.hit}% for ${f.counter.dmg}.`;
    wrap(ctx, note, x + 30, fy + 120, w - 60, 17, F.body(13), f.lethal ? '#ffd740' : '#dfe6ff');
  } else {
    panel(ctx, x + 14, fy, w - 28, 150, 'rgba(14,20,52,.96)', '#2a3a8f');
    const hov = state.hover;
    const terr = hov ? TERRAIN[tileChar(state.mission, hov.x, hov.y)] : null;
    txt(ctx, terr ? '⬢ ' + terr.name.toUpperCase() : '⬢ BATTLEFIELD', x + 30, fy + 30, F.hud(15), '#00e5ff');
    wrap(ctx, terr ? terr.blurb : 'Cyan tiles: move. Pink rings: strike. Hover an enemy to read the forecast before you commit — cover, height and curses all show their math.',
      x + 30, fy + 58, w - 60, 19, F.body(14), '#dfe6ff');
    txt(ctx, 'CLICK move / strike · 1–4 abilities · SPACE guard · TAB next foe', x + 30, fy + 128, F.hud(12), '#8f97c9');
  }
  // Combo + streak strip.
  if (state.combo > 1) {
    glow(ctx, '#ffb02e', 12, () => txt(ctx, `COMBO ×${state.combo}`, x + w - 24, 562, F.title(20), '#ffb02e', 'right'));
  }
  txt(ctx, `KILLS ${state.kills}   CRITS ${state.crits}   PAR ${state.mission.par} ROUNDS`, x + 18, 562, F.hud(13), '#8f97c9');
}

function drawToolbar(ctx, state, t) {
  const active = state.units.find((u) => u.id === state.activeId);
  const rects = abilityRects();
  const heroTurn = active && active.side === 'hero' && !state.animating && state.screen === 'battle';
  const defs = active && active.side === 'hero' ? [
    { icon: '⚔', name: 'STRIKE', sub: `1 AP · RNG ${active.range} · DMG ${active.dmg}`, desc: 'Hover a pink-ringed foe for the forecast.' },
    ...active.abilities.map((a) => ({
      icon: a.icon, name: a.name.toUpperCase(),
      sub: `${a.ap} AP · CD ${a.cd}${active.cd[a.id] ? ' · READY IN ' + active.cd[a.id] : ''}`,
      desc: a.desc, ability: a,
    })),
    { icon: '▣', name: 'GUARD / WAIT', sub: 'END ACTIVATION', desc: 'End this hero’s turn braced: −3 damage until next activation.' },
  ] : [];
  rects.forEach((r, i) => {
    const d = defs[i];
    const selected = state.mode === i || (i === 0 && state.mode === 'strike');
    const cooling = d && d.ability && active.cd[d.ability.id] > 0;
    const noAp = d && ((d.ability && active.ap < d.ability.ap) || (i === 0 && active.ap < 1));
    panel(ctx, r.x, r.y, r.w, r.h,
      selected ? 'rgba(74,20,80,.97)' : 'rgba(13,16,44,.94)',
      selected ? '#ff2d95' : heroTurn && d && !cooling && !noAp ? '#5a44b8' : '#2a2560');
    if (!d) {
      txt(ctx, active && active.side === 'enemy' ? 'ENEMY TURN' : '—', r.x + r.w / 2, r.y + 56, F.hud(14), '#5f67a8', 'center');
      return;
    }
    const dim = cooling || noAp || !heroTurn;
    txt(ctx, d.icon, r.x + 26, r.y + 42, F.title(26), dim ? '#5f67a8' : '#ffd740', 'center');
    txt(ctx, String(i + 1), r.x + r.w - 14, r.y + 22, F.hud(12), '#8f97c9', 'center');
    wrap(ctx, d.name, r.x + 48, r.y + 30, r.w - 56, 16, F.hud(14), dim ? '#7d84b8' : '#ffffff');
    txt(ctx, d.sub, r.x + 14, r.y + 62, F.hud(11), cooling ? '#ff8fc7' : '#00e5ff');
    wrap(ctx, d.desc, r.x + 14, r.y + 78, r.w - 26, 12, F.body(10.5), dim ? '#5f67a8' : '#b9c1ea');
  });
  // Battle log.
  panel(ctx, 724, 598, 530, 100, 'rgba(8,10,32,.94)');
  txt(ctx, 'BATTLE LOG', 742, 620, F.hud(12), '#8f97c9');
  state.log.slice(-4).forEach((line, i) => {
    ctx.font = F.body(12.5);
    let shown = line;
    while (ctx.measureText(shown).width > 496 && shown.length > 8) shown = shown.slice(0, -2);
    if (shown !== line) shown = shown.trimEnd() + '…';
    txt(ctx, shown, 742, 642 + i * 15, F.body(12.5), i === state.log.slice(-4).length - 1 ? '#ffffff' : '#9aa3d6');
  });
}

function drawFx(ctx, state, t) {
  for (const p of state.projectiles) {
    const k = Math.min(1, p.t);
    const x = p.x1 + (p.x2 - p.x1) * k, y = p.y1 + (p.y2 - p.y1) * k - Math.sin(k * Math.PI) * 26;
    glow(ctx, p.color, 14, () => {
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = p.color; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(p.x1 + (p.x2 - p.x1) * Math.max(0, k - 0.16), p.y1 + (p.y2 - p.y1) * Math.max(0, k - 0.16)); ctx.lineTo(x, y); ctx.stroke();
    });
  }
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of state.floaters) {
    const k = f.t / f.life;
    ctx.globalAlpha = Math.max(0, 1 - k * k);
    glow(ctx, f.color, 10, () => txt(ctx, f.text, f.x, f.y - k * 46, F.title(f.size || 21), f.color, 'center'));
  }
  ctx.globalAlpha = 1;
}

function drawBanner(ctx, state, t) {
  if (!state.banner || t > state.banner.until) return;
  const remain = state.banner.until - t;
  ctx.save();
  ctx.globalAlpha = Math.min(1, remain / 350);
  ctx.fillStyle = 'rgba(5,6,20,.55)'; ctx.fillRect(0, 286, VIEW.w, 128);
  glow(ctx, '#ff2d95', 22, () => txt(ctx, state.banner.text, VIEW.w / 2, 348, F.title(46), '#ffffff', 'center'));
  if (state.banner.sub) txt(ctx, state.banner.sub, VIEW.w / 2, 384, F.hud(17), '#aef4ff', 'center');
  ctx.restore();
}

function drawTitle(ctx, state, t) {
  ctx.fillStyle = 'rgba(4,5,18,.88)'; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  glow(ctx, '#ff2d95', 26, () => txt(ctx, 'SIGILFALL', VIEW.w / 2, 118, F.title(84), '#ffffff', 'center'));
  glow(ctx, '#00e5ff', 18, () => txt(ctx, 'T A C T I C S', VIEW.w / 2, 164, F.title(40), '#00e5ff', 'center'));
  txt(ctx, 'Five banners. One neon grid. Every shot shows its math before you take it.', VIEW.w / 2, 202, F.body(18), '#dfe6ff', 'center');
  txt(ctx, 'MOVE ON CYAN  ·  STRIKE THE PINK RINGS  ·  HOLD BULWARKS  ·  TAKE THE HIGH SIGIL', VIEW.w / 2, 232, F.hud(14), '#ffd740', 'center');
  txt(ctx, 'CHOOSE YOUR BATTLE', VIEW.w / 2, 312, F.hud(16), '#8f97c9', 'center');
  const cards = [...MISSIONS, null];
  missionCardRects().forEach((r, i) => {
    const m = cards[i];
    const locked = m && i > state.unlocked;
    const hover = state.hoverCard === i;
    panel(ctx, r.x, r.y, r.w, r.h, hover && !locked ? 'rgba(52,22,92,.98)' : 'rgba(13,16,44,.96)',
      locked ? '#2a2560' : hover ? '#ff2d95' : '#5a44b8');
    if (!m) {
      txt(ctx, 'SKIRMISH', r.x + 20, r.y + 44, F.title(24), '#00e5ff');
      wrap(ctx, 'A shuffled war-band on the Ember Gate grid. A fresh seed every visit — the banners demand a rematch.', r.x + 20, r.y + 76, r.w - 40, 20, F.body(14), '#dfe6ff');
      txt(ctx, '▶  PLAY NOW', r.x + 20, r.y + r.h - 24, F.hud(16), '#3dff8f');
      return;
    }
    txt(ctx, m.name, r.x + 20, r.y + 40, F.hud(17), locked ? '#5f67a8' : '#ffd740');
    wrap(ctx, m.brief, r.x + 20, r.y + 70, r.w - 40, 20, F.body(14), locked ? '#5f67a8' : '#dfe6ff');
    txt(ctx, `FOES ${m.foes.length}   PAR ${m.par} ROUNDS`, r.x + 20, r.y + r.h - 52, F.hud(13), '#8f97c9');
    txt(ctx, locked ? '🔒 WIN THE PREVIOUS BATTLE' : '▶  PLAY NOW', r.x + 20, r.y + r.h - 24, F.hud(16), locked ? '#5f67a8' : '#3dff8f');
  });
  txt(ctx, 'Mouse or keyboard: arrows move the cursor, Enter confirms, 1–4 abilities, Space guards, Tab cycles foes, Esc cancels.', VIEW.w / 2, 586, F.body(14), '#9aa3d6', 'center');
  txt(ctx, 'MARA ◆ Vanguard   KAEL ▲ Lancer   SERA ◎ Arbalest   IGNIS ✺ Pyromancer   WREN ✿ Runesmith', VIEW.w / 2, 622, F.hud(15), '#e8ecff', 'center');
  txt(ctx, 'A complete turn-based tactics campaign — 3 missions, boss finale, seeded skirmish.', VIEW.w / 2, 662, F.body(13), '#5f67a8', 'center');
}

function drawResult(ctx, state, t) {
  ctx.fillStyle = 'rgba(4,5,18,.68)'; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const win = state.screen === 'victory';
  panel(ctx, 340, 120, 600, 470, 'rgba(12,14,44,.98)', win ? '#ffb02e' : '#ff5252');
  glow(ctx, win ? '#ffb02e' : '#ff5252', 24, () =>
    txt(ctx, win ? 'VICTORY' : 'BANNERS FALLEN', VIEW.w / 2, 196, F.title(52), '#ffffff', 'center'));
  txt(ctx, win ? 'The sigil holds. The grid is yours.' : 'The grid keeps what it catches. Reform and retry.', VIEW.w / 2, 232, F.body(16), '#dfe6ff', 'center');
  const stars = win ? (state.round <= state.mission.par ? 3 : state.round <= state.mission.par + 3 ? 2 : 1) : 0;
  txt(ctx, '★'.repeat(stars) + '☆'.repeat(3 - stars), VIEW.w / 2, 282, F.title(38), '#ffd740', 'center');
  const rows = [
    ['RENOWN', String(state.renown)], ['ROUNDS', `${state.round}  (par ${state.mission.par})`],
    ['KILLS', String(state.kills)], ['CRITICAL HITS', String(state.crits)],
    ['BANNERS STANDING', `${state.units.filter((u) => u.side === 'hero' && alive(u)).length} / 5`],
    ['BEST COMBO', '×' + Math.max(1, state.bestCombo)],
  ];
  rows.forEach(([k, v], i) => {
    const y = 330 + i * 30;
    txt(ctx, k, 440, y, F.hud(15), '#8f97c9');
    txt(ctx, v, 840, y, F.title(19), '#ffffff', 'right');
  });
  const rects = resultRects();
  panel(ctx, rects.primary.x, rects.primary.y, rects.primary.w, rects.primary.h, 'rgba(74,20,80,.98)', '#ff2d95');
  txt(ctx, win && state.missionIndex < 2 ? 'NEXT MISSION ▶' : win ? 'PLAY AGAIN' : 'RETRY BATTLE',
    rects.primary.x + rects.primary.w / 2, rects.primary.y + 35, F.hud(16), '#ffffff', 'center');
  panel(ctx, rects.menu.x, rects.menu.y, rects.menu.w, rects.menu.h, 'rgba(20,24,66,.98)', '#5a44b8');
  txt(ctx, 'MISSION MENU', rects.menu.x + rects.menu.w / 2, rects.menu.y + 35, F.hud(16), '#dfe6ff', 'center');
}

function drawHelp(ctx, state) {
  ctx.fillStyle = 'rgba(4,5,18,.78)'; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  panel(ctx, 290, 70, 700, 580, 'rgba(12,14,44,.99)', '#00e5ff');
  txt(ctx, 'HOW TO COMMAND', VIEW.w / 2, 124, F.title(32), '#ffffff', 'center');
  const lines = [
    ['TURN ORDER', 'Heroes and enemies activate one at a time by speed — the ribbon up top is the exact order. Each activation grants 2 AP.'],
    ['MOVE + STRIKE', 'Cyan tiles are reachable moves (1 AP). Pink-ringed enemies can be struck (1 AP). Move first, then strike, or strike twice.'],
    ['FORECAST', 'Hover any enemy: hit %, damage, crit, cover/height/curse modifiers and the counterattack are all shown before you commit.'],
    ['TERRAIN', 'Bulwark +25 evade · High Sigil +1 range/+15 hit/+2 dmg · Ember Vent burns 3 · Moon Shrine heals 4 · Walls block sight.'],
    ['ABILITIES', 'Every hero has two signature abilities on cooldowns (keys 2 and 3). Guard (Space) ends braced for −3 damage.'],
    ['WIN', 'Defeat the whole enemy force before your five banners fall. Faster wins earn more stars and renown.'],
  ];
  let y = 166;
  for (const [h, b] of lines) {
    txt(ctx, h, 340, y, F.hud(15), '#ffd740');
    y = wrap(ctx, b, 340, y + 22, 600, 19, F.body(14), '#dfe6ff') + 14;
  }
  txt(ctx, 'Click anywhere or press Esc to close', VIEW.w / 2, 622, F.body(13), '#8f97c9', 'center');
}

export function drawScene(ctx, state, t) {
  ctx.save();
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  drawBackdrop(ctx, t);
  // Board frame + tiles + overlays + units.
  panel(ctx, BOARD.x - 10, BOARD.y - 10, COLS * BOARD.tile + 20, ROWS * BOARD.tile + 20, 'rgba(8,10,34,.96)', '#3d2a7a');
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(ctx, state, x, y, t);
  drawOverlays(ctx, state, t);
  const sorted = state.units.filter(alive).slice().sort((a, b) => (a.py ?? a.y) - (b.py ?? b.y));
  for (const u of sorted) drawUnit(ctx, state, u, t);
  drawFx(ctx, state, t);
  drawTopBar(ctx, state, t);
  drawSidePanel(ctx, state, t);
  drawToolbar(ctx, state, t);
  drawBanner(ctx, state, t);
  if (state.screen === 'title') drawTitle(ctx, state, t);
  if (state.screen === 'victory' || state.screen === 'defeat') drawResult(ctx, state, t);
  if (state.helpOpen) drawHelp(ctx, state);
  ctx.restore();
}
