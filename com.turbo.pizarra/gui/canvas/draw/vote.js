// Votes on the overlay (whiteboard-frontend.md, section 10, "Voting mode"): my own
// hearts while a round runs (dots with an X until #169), and each element's
// total after it ends, the winners marked by a thin green border and a "★ n" pill. No DOM here, so node --test can check the maths.
// Nobody else's votes exist in the browser: the server never sends them.
import { VOTE_DOT_R, VOTE_DOT_GAP, VOTE_DOT_HIT, VOTE_TOP } from '../../limits.js';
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

// Where `n` dots sit on an element's screen box: from its top-right corner
// leftwards, then on more rows when the box is too narrow. Only as many rows
// as fit in the box (at least one dot), so dots never cover a neighbour and
// steal its clicks. Screen pixels.
export function dotPoints(box, n) {
  const step = 2 * VOTE_DOT_R + VOTE_DOT_GAP;
  const inset = VOTE_DOT_GAP + VOTE_DOT_R;
  const perRow = Math.max(1, Math.floor((box.w - VOTE_DOT_GAP) / step));
  const rows = Math.max(1, Math.floor((box.h - VOTE_DOT_GAP) / step));
  const out = [];
  for (let i = 0; i < Math.min(n, perRow * rows); i += 1) {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    out.push({ x: box.x + box.w - inset - col * step, y: box.y + inset + row * step });
  }
  return out;
}

// Whether screen point (px, py) is on one of the dots, or within VOTE_DOT_HIT
// of one, so a vote is easy to take back. The dot itself always counts, even
// where it spills past a tiny element (zoomed out). The extra distance counts
// only inside the element's box, so a click on a neighbour never takes a vote
// back, and only on an element at least three dots wide and tall, so on a
// small one most of it still adds a vote.
export function onDot(box, n, px, py) {
  const inBox = px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h;
  const step = 2 * VOTE_DOT_R + VOTE_DOT_GAP;
  const reach = inBox && Math.min(box.w, box.h) >= 3 * step ? VOTE_DOT_R + VOTE_DOT_HIT : VOTE_DOT_R;
  return dotPoints(box, n).some((p) => Math.hypot(p.x - px, p.y - py) <= reach);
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

// My hearts sit where the dots sat, with the same hit area (#169).
export const heartPoints = dotPoints;
export const onHeart = onDot;

// One filled heart centred on p, inside the circle of radius r (a dot's size):
// a path of canvas commands, [op, ...args], so tests can check its extent.
export function heartPath(p, r = VOTE_DOT_R) {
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

// v: { mine: {id: n} | null, tint, totals: {id: n} | null, top: Set, winners?: Set }
// boxOf(id) -> the element's screen box, or null when it is not drawn.
export function drawVotes(ctx, tokens, v, boxOf) {
  if (!v) return;
  if (v.mine) {
    // A filled heart in the strong tone of my tint (the one on name tags), with
    // a ring of the surface so it stands out on a sticky of the same colour.
    const color = PEOPLE[v.tint] || tokens.onTints[v.tint] || tokens.accent;
    const ring = tokens.surface;
    for (const [id, n] of Object.entries(v.mine)) {
      const box = boxOf(id);
      if (!box || n <= 0) continue;
      for (const p of heartPoints(box, n)) {
        ctx.beginPath();
        for (const [op, ...args] of heartPath(p)) ctx[op](...args);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = ring;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineJoin = 'miter';
      }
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
