// Votes on the overlay (whiteboard-frontend.md, section 10, "Voting mode"): my own
// hearts while a round runs, and each element's total after it ends, the winners
// marked by a thin green border and a "★ n" pill. A heart reads as a sticker in
// my people colour (#213): a white outline, a soft highlight and two shadows; it
// pops in with a burst of dots and shrinks away when taken back (makeHeartMotion).
// No DOM here, so node --test can check the maths.
// Nobody else's votes exist in the browser: the server never sends them.
import {
  VOTE_HEART_R, VOTE_HEART_STEP, VOTE_HEART_IN, VOTE_HEART_HIT, VOTE_TOP,
  VOTE_POP_MS, VOTE_POP_PEAK_MS, VOTE_DROP_MS,
} from '../../limits.js';
import { TINTS } from '../tokens.js';
import { PEOPLE } from '../../colors.js';

// What can get votes: stickies, shapes and text boxes (not arrows, sections or tables).
export const VOTABLE = new Set(['sticky', 'rect', 'ellipse', 'diamond', 'text']);

// My tint, as the server picks it for my presence (backend core/presence.py,
// color_of): FNV-1a of the UTF-8 bytes of my caller id.
export function tintOf(callerId) {
  let h = 2166136261;
  for (const b of new TextEncoder().encode(String(callerId || ''))) {
    h = Math.imul(h ^ b, 16777619) >>> 0;
  }
  return TINTS[h % TINTS.length];
}

// The small tilt of each heart in a fan, degrees, by its place (a lone heart
// too): each leans a little its own way, like stickers put on by hand.
const TILTS = [8, -12, 5, -9, 11, -6];

// Where `n` of my hearts sit on an element's screen box: the first hangs over
// its top-right corner like a sticker, the next ones fan out leftwards
// (VOTE_HEART_STEP apart, so they overlap), then on more rows when the box is
// too narrow. Only as many rows as reach into the box (at least one heart).
// Each point is {x, y, a}: the heart's centre and its tilt in radians. Screen pixels.
export function heartPoints(box, n) {
  const step = VOTE_HEART_STEP;
  const perRow = Math.max(1, Math.floor((box.w - 2 * VOTE_HEART_IN) / step) + 1);
  const rows = Math.max(1, Math.floor((box.h - 2 * VOTE_HEART_IN) / step) + 1);
  const out = [];
  const count = Math.min(n, perRow * rows);
  for (let i = 0; i < count; i += 1) {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    // Tilted by its place, also when alone, so the corner heart never snaps
    // between straight and tilted as votes come and go.
    const a = (TILTS[i % TILTS.length] * Math.PI) / 180;
    out.push({ x: box.x + box.w - VOTE_HEART_IN - col * step, y: box.y + VOTE_HEART_IN + row * step, a });
  }
  return out;
}

// Whether screen point (px, py) is on one of my hearts, or within VOTE_HEART_HIT
// of one, so a vote is easy to take back. Outside the element's box only the
// corner heart counts, the part that hangs past the corner: the fan along the
// top edge never takes a click from a neighbour (and voteAt lets an element
// under the pointer win there, but for the corner heart's middle). Inside the
// box, a heart reaches its full size (plus the extra distance on an element at
// least three hearts wide and tall) while my hearts cover little of the
// element, and shrinks smoothly to its middle (half its size, the old dot's)
// as they cover more: from half of HEART_COVER_MAX to one and a half times it.
// So a small element zoomed out, or a short one with several hearts, still
// takes new votes, and one more heart never halves the others' reach at once.
export const HEART_COVER_MAX = 1 / 3;
export function heartCover(box, n) {
  const pts = heartPoints(box, n);
  if (!pts.length || box.w <= 0 || box.h <= 0) return 0;
  const cols = new Set(pts.map((p) => p.x)).size;
  const rows = new Set(pts.map((p) => p.y)).size;
  const w = Math.min(box.w, (cols - 1) * VOTE_HEART_STEP + VOTE_HEART_IN + VOTE_HEART_R);
  const h = Math.min(box.h, (rows - 1) * VOTE_HEART_STEP + VOTE_HEART_IN + VOTE_HEART_R);
  return (w * h) / (box.w * box.h);
}
export function onHeart(box, n, px, py) {
  const pts = heartPoints(box, n);
  if (n <= 0 || !pts.length) return false;
  const inBox = px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h;
  if (!inBox) return Math.hypot(pts[0].x - px, pts[0].y - py) <= VOTE_HEART_R;
  const big = Math.min(box.w, box.h) >= 3 * VOTE_HEART_STEP;
  const full = big ? VOTE_HEART_R + VOTE_HEART_HIT : VOTE_HEART_R;
  const k = clamp01((heartCover(box, n) - HEART_COVER_MAX / 2) / HEART_COVER_MAX);
  const reach = full - (full - VOTE_HEART_R / 2) * k;
  return pts.some((p) => Math.hypot(p.x - px, p.y - py) <= reach);
}

// Whether screen point (px, py) is on the middle (half the size) of my corner
// heart: there a click takes the vote back even over a neighbouring idea.
export function onHeartMiddle(box, n, px, py) {
  const [p] = n > 0 ? heartPoints(box, n) : [];
  return !!p && Math.hypot(p.x - px, p.y - py) <= VOTE_HEART_R / 2;
}

const inside = (b, px, py) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
// Whether a shape lies behind the voted idea's top-right corner, where the
// corner heart sits: a zone the idea is on, even when the idea pokes past it.
const behindCorner = (shape, box) => !!shape && inside(shape, box.x + box.w, box.y);

// What a click at screen point (px, py) does in voting mode: {id, delta} or null.
// mine: my counts {id: n}, drawn in that order (the last on top); boxOf(id) ->
// an element's screen box or null; under: {id, type, box} of the element under
// the pointer, or null; left: my votes left. On one of my hearts it takes that
// vote back, the last-drawn element first. A heart hanging past its corner over
// a neighbouring idea leaves the click to that idea's own hearts and then to
// the idea itself, but not on the heart's middle, not over a shape behind the
// voted idea's top-right corner (a zone it sits on), and not with no votes left.
export function voteTarget(mine, boxOf, under, px, py, left) {
  for (const [id, n] of Object.entries(mine || {}).reverse()) {
    const box = boxOf(id);
    if (!box || !onHeart(box, n, px, py)) continue;
    if (!inside(box, px, py) && under && under.id !== id && VOTABLE.has(under.type) && (left || 0) > 0
      && !onHeartMiddle(box, n, px, py) && !behindCorner(under.box, box)) continue;
    return { id, delta: -1 };
  }
  return under ? { id: under.id, delta: 1 } : null;
}

// The ids whose total is among the VOTE_TOP highest, ties included: with totals
// 5, 4, 4, 2 the three highest are 5, 4, 4; with 5, 3, 3, 3 all four count.
export function topIds(totals, top = VOTE_TOP) {
  const counts = Object.values(totals || {}).filter((n) => n > 0).sort((a, b) => b - a);
  if (!counts.length) return new Set();
  const cut = counts[Math.min(top, counts.length) - 1];
  return new Set(Object.entries(totals).filter(([, n]) => n >= cut && n > 0).map(([id]) => id));
}

// The winners: the element(s) with the single highest total, ties included.
export function winnerIds(totals) {
  const best = Math.max(0, ...Object.values(totals || {}));
  if (best <= 0) return new Set();
  return new Set(Object.entries(totals).filter(([, n]) => n === best).map(([id]) => id));
}

// One filled heart centred on p, inside the square of half-side r: a path of
// canvas commands, [op, ...args], so tests can check its extent.
export function heartPath(p, r = VOTE_HEART_R) {
  const { x, y } = p;
  const top = y - r * 0.55;    // where the two lobes meet
  const bottom = y + r * 0.95; // the point
  return [
    ['moveTo', x, bottom],
    ['bezierCurveTo', x - r * 0.25, y + r * 0.6, x - r, y + r * 0.2, x - r, y - r * 0.25],
    ['bezierCurveTo', x - r, y - r * 0.85, x - r * 0.2, y - r * 0.95, x, top],
    ['bezierCurveTo', x + r * 0.2, y - r * 0.95, x + r, y - r * 0.85, x + r, y - r * 0.25],
    ['bezierCurveTo', x + r, y + r * 0.2, x + r * 0.25, y + r * 0.6, x, bottom],
    ['closePath'],
  ];
}

// Motion (#213). Times are ms since the change; every function is pure.
const clamp01 = (k) => Math.max(0, Math.min(1, k));
const DEG = Math.PI / 180;

// Adding a vote: the heart pops from nothing to 1.3 times its size by
// VOTE_POP_PEAK_MS, dips to 0.9, and settles at 1 by VOTE_POP_MS.
export function popScale(t) {
  if (t <= 0) return 0;
  const peak = VOTE_POP_PEAK_MS;
  const dip = peak + (VOTE_POP_MS - peak) * 0.45;
  if (t < peak) { const k = t / peak; return 1.3 * (1 - (1 - k) * (1 - k)); }
  if (t < dip) return 1.3 - 0.4 * ((t - peak) / (dip - peak));
  if (t < VOTE_POP_MS) return 0.9 + 0.1 * ((t - dip) / (VOTE_POP_MS - dip));
  return 1;
}

// While it pops the heart also swings into place: -18° to 6° at the peak, then straight.
export function popTurn(t) {
  if (t <= 0) return -18 * DEG;
  if (t < VOTE_POP_PEAK_MS) return (-18 + 24 * (t / VOTE_POP_PEAK_MS)) * DEG;
  return 6 * DEG * (1 - clamp01((t - VOTE_POP_PEAK_MS) / (VOTE_POP_MS - VOTE_POP_PEAK_MS)));
}

// The burst: five small dots fly out from the heart's centre and fade.
const BURST = [[-26, -20], [22, -26], [28, 8], [-22, 14], [2, -34]];
export function burstDots(p, t) {
  if (t <= 0 || t >= VOTE_POP_MS) return [];
  const k = t / VOTE_POP_MS;
  const e = 1 - (1 - k) ** 3;
  return BURST.map(([dx, dy], i) => ({ x: p.x + dx * e, y: p.y + dy * e, r: 3.5 * (1 - 0.3 * k), alpha: 1 - k * k, i }));
}

// Taking a vote back: the heart shrinks to half, drops 10 px and fades out by VOTE_DROP_MS.
export function dropLook(t) {
  const k = clamp01(t / VOTE_DROP_MS);
  return { scale: 1 - 0.5 * k, dy: 10 * k, alpha: 1 - k };
}

// Which of my hearts are popping in or dropping out. see() compares my counts
// with the last ones it saw: each heart added starts a pop, each one taken back
// a drop at the place it had. The first look and a round's end start nothing,
// and neither does anything with reduced motion: hearts just appear and go.
export function makeHeartMotion() {
  let last = null;
  let pops = [];  // {id, i, start}
  let drops = []; // {id, i, n: the count before, start}
  const not = (id, i) => (x) => !(x.id === id && x.i === i);
  return {
    see(mine, now, reduced = false) {
      if (!mine) { last = null; pops = []; drops = []; return; }
      if (last && !reduced) {
        for (const id of new Set([...Object.keys(last), ...Object.keys(mine)])) {
          const was = last[id] || 0;
          const is = mine[id] || 0;
          // A heart added back while it still drops: the drop stops, the pop starts.
          for (let i = was; i < is; i += 1) { pops = pops.filter(not(id, i)); drops = drops.filter(not(id, i)); pops.push({ id, i, start: now }); }
          for (let i = is; i < was; i += 1) { pops = pops.filter(not(id, i)); drops.push({ id, i, n: was, start: now }); }
        }
      }
      if (reduced) { pops = []; drops = []; }
      last = { ...mine };
      pops = pops.filter((x) => now - x.start < VOTE_POP_MS);
      drops = drops.filter((x) => now - x.start < VOTE_DROP_MS);
    },
    // How long ago heart i of element id started to pop, or null when it rests.
    popAge(id, i, now) {
      const x = pops.find((q) => q.id === id && q.i === i);
      return x && now - x.start < VOTE_POP_MS ? now - x.start : null;
    },
    drops: () => drops.slice(),
    busy: () => pops.length > 0 || drops.length > 0,
  };
}

// A lighter tone of a #rrggbb colour, for the burst.
function lighter(hex, t = 0.6) {
  if (!/^#[0-9a-f]{6}$/i.test(String(hex))) return '#FFFFFF';
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// One heart as a sticker, centred on p and tilted by p.a: a white outline that
// casts two shadows (a close one and a wide soft one), the heart in `color`, a
// soft highlight on its upper left and a small gloss stroke. look: {scale,
// alpha, dy, turn} while it pops in or drops out.
export const HEART_OUTLINE = 2.5;
function heartShape(ctx, r) {
  ctx.beginPath();
  for (const [op, ...args] of heartPath({ x: 0, y: 0 }, r)) ctx[op](...args);
}
export function drawHeart(ctx, p, color, look = {}) {
  const { scale = 1, alpha = 1, dy = 0, turn = 0 } = look;
  if (scale <= 0.01 || alpha <= 0) return;
  const r = VOTE_HEART_R;
  // Shadows ignore the transform: scale them by the device pixels and the pop.
  const m = ctx.getTransform?.();
  const px = ((m && m.a) || 1) * scale;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(p.x, p.y + dy);
  ctx.rotate((p.a || 0) + turn);
  ctx.scale(scale, scale);
  heartShape(ctx, r + HEART_OUTLINE);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowOffsetX = 0;
  for (const [y, blur, a] of [[6, 8, 0.25], [2, 2, 0.45]]) {
    ctx.shadowColor = `rgba(0, 0, 0, ${a})`;
    ctx.shadowOffsetY = y * px;
    ctx.shadowBlur = blur * px;
    ctx.fill();
  }
  ctx.shadowColor = 'rgba(0, 0, 0, 0)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  heartShape(ctx, r);
  ctx.fillStyle = color;
  ctx.fill();
  const g = ctx.createRadialGradient?.(-0.35 * r, -0.45 * r, 0, -0.35 * r, -0.45 * r, 1.15 * r);
  if (g && typeof g.addColorStop === 'function') {
    g.addColorStop(0, 'rgba(255, 255, 255, 0.6)');
    g.addColorStop(0.4, 'rgba(255, 255, 255, 0.12)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(-0.64 * r, -0.28 * r);
  ctx.quadraticCurveTo(-0.58 * r, -0.68 * r, -0.2 * r, -0.66 * r);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 0.14 * r;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawBurst(ctx, p, t, colors) {
  for (const d of burstDots(p, t)) {
    ctx.save();
    ctx.globalAlpha = d.alpha;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, 2 * Math.PI);
    ctx.fillStyle = colors[d.i % colors.length];
    ctx.fill();
    ctx.restore();
  }
}

// The winner's border: 2 px, drawn just outside the element's own outline.
export const WINNER_BORDER = 2;
export function winnerFrame(box) {
  const d = WINNER_BORDER / 2;
  return [box.x - d, box.y - d, box.w + 2 * d, box.h + 2 * d];
}

function pill(ctx, text, right, top, bg, fg, border, tokens) {
  ctx.font = `600 12px ${tokens.font}`;
  const w = Math.max(20, ctx.measureText(text).width + 12);
  const x = right - w;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, top, w, 20, 10) : ctx.rect(x, top, w, 20);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = 1; ctx.stroke(); }
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, top + 10);
  ctx.textAlign = 'start';
}

// v: { mine: {id: n} | null, tint, totals: {id: n} | null, top: Set, winners?: Set,
//      motion?: makeHeartMotion() (seen already), now?: ms }
// boxOf(id) -> the element's screen box, or null when it is not drawn.
export function drawVotes(ctx, tokens, v, boxOf) {
  if (!v) return;
  if (v.mine) {
    // My hearts in the strong tone of my people colour (the one on name tags).
    const color = PEOPLE[v.tint] || tokens.onTints?.[v.tint] || tokens.accent;
    const burst = [color, lighter(color), '#FFFFFF', lighter(color, 0.3), lighter(color)];
    const motion = v.motion || null;
    const now = v.now || 0;
    for (const [id, n] of Object.entries(v.mine)) {
      const box = boxOf(id);
      if (!box || n <= 0) continue;
      const pts = heartPoints(box, n);
      const popping = [];
      // From the left: the corner heart ends on top, as in a fan.
      for (let i = pts.length - 1; i >= 0; i -= 1) {
        const t = motion ? motion.popAge(id, i, now) : null;
        if (t !== null) popping.push([pts[i], t]);
        else drawHeart(ctx, pts[i], color);
      }
      for (const [p, t] of popping) {
        drawBurst(ctx, p, t, burst);
        drawHeart(ctx, p, color, { scale: popScale(t), turn: popTurn(t) });
      }
    }
    for (const d of motion ? motion.drops() : []) {
      const box = boxOf(d.id);
      const p = box && heartPoints(box, d.n)[d.i];
      if (p) drawHeart(ctx, p, color, dropLook(now - d.start));
    }
  }
  if (v.totals) {
    for (const [id, n] of Object.entries(v.totals)) {
      const box = boxOf(id);
      if (!box || n <= 0) continue;
      // A winner gets a thin (2 px) solid green border on its own outline and a
      // green "★ n" pill; no wash, so its colour and text stay readable (#169).
      // Every other idea gets a neutral pill (no dashes, no pattern).
      const win = tokens.success || tokens.accent;
      const onWin = tokens.onSuccess || tokens.surface;
      const winner = !!(v.winners && v.winners.has(id));
      if (winner) {
        ctx.save();
        const [x, y, w, h] = winnerFrame(box);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, w, h, 4); else ctx.rect(x, y, w, h);
        ctx.strokeStyle = win;
        ctx.lineWidth = WINNER_BORDER;
        ctx.stroke();
        ctx.restore();
      }
      pill(ctx, winner ? `★ ${n}` : String(n), box.x + box.w + 10, box.y - 14,
        winner ? win : tokens.surface, winner ? onWin : tokens.text,
        winner ? null : tokens.borderStrong, tokens);
    }
  }
}
