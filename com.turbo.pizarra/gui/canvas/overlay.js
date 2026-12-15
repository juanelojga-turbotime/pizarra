// The overlay layer (whiteboard-frontend.md, section 9): my selection and its
// handles, the box being dragged out, other people's holds (a 2 px border in
// their colour and a name tag), the quick-add buttons, elements being dragged,
// the "Not saved, retrying" mark, and the Pana glow. An arrow is marked along
// its route, with a handle on each end; the arrow being drawn or re-ended and
// the anchor dots of the element under the pointer are drawn here too. A
// selected locked element shows a small lock (step 6). My vote dots and a
// round's results are drawn here too (draw/vote.js).
import { HANDLE_PX, GLOW_MS, GHOST_MS, QUICK_ADD_GAP, DOT_PX, LOCK_PX, TEXT_FRAME_PX } from '../limits.js';
import { toScreen } from './camera.js';
import { drawOrder, drawElement, drawnBox } from './scene.js';
import { isShape } from './draw/frame.js';
import { shapePath } from './draw/shape.js';
import { ANCHORS, anchorPoint } from './route.js';
import { drawTableChrome } from './draw/table.js';
import { drawVotes } from './draw/vote.js';
import { glowAlpha, groupByPerson } from '../ui/glow.js';
import { personColor } from '../colors.js';

const SIDES = ['right', 'bottom', 'left', 'top'];

// FigJam's selection colour and the radius of a connection dot, screen pixels.
export const SELECTION_BLUE = '#0D99FF';
const SELECTION_DOT_R = 3.5;

// Where the quick-add plus of each side sits, in board units.
export function plusPoints(el, zoom) {
  const off = QUICK_ADD_GAP / 2 + 6 / zoom;
  return {
    right: [el.x + el.w + off, el.y + el.h / 2],
    left: [el.x - off, el.y + el.h / 2],
    bottom: [el.x + el.w / 2, el.y + el.h + off],
    top: [el.x + el.w / 2, el.y - off],
  };
}

export const PLUS_R = 11; // screen pixels
export const sides = SIDES;

// How far the pluses reach out from the sticky's edge, in screen pixels: the
// plus centre, its radius and the 2 px the click allows around it.
export const plusReach = (zoom) => (QUICK_ADD_GAP / 2) * zoom + 6 + PLUS_R + 2;

// Whether a screen point is in the sticky's box grown by the pluses' reach:
// the hover stays here, so the pointer can travel from the sticky to a plus.
// HOVER_SLACK_PX more on every side, so a hand that overshoots keeps them.
export const HOVER_SLACK_PX = 24;
export function nearPluses(el, cam, sx, sy) {
  const [x, y] = toScreen(cam, el.x, el.y);
  const m = plusReach(cam.zoom) + HOVER_SLACK_PX;
  return sx >= x - m && sx <= x + el.w * cam.zoom + m && sy >= y - m && sy <= y + el.h * cam.zoom + m;
}

// The side whose plus shows: the side of the element's box nearest screen
// point (sx, sy), measured to each edge in screen pixels. Inside the box the
// diagonals split it; outside, the edge the point faces. Ties go in the order
// right, bottom, left, top. The overlay draws only this plus and the click
// takes only this plus, so what shows is what a click uses (issue #178).
export function nearestSide(el, cam, sx, sy) {
  const [x0, y0] = toScreen(cam, el.x, el.y);
  const x1 = x0 + el.w * cam.zoom;
  const y1 = y0 + el.h * cam.zoom;
  const cx = Math.min(Math.max(sx, x0), x1);
  const cy = Math.min(Math.max(sy, y0), y1);
  const d = {
    right: Math.hypot(sx - x1, sy - cy),
    bottom: Math.hypot(sx - cx, sy - y1),
    left: Math.hypot(sx - x0, sy - cy),
    top: Math.hypot(sx - cx, sy - y0),
  };
  return SIDES.reduce((best, side) => (d[side] < d[best] ? side : best), SIDES[0]);
}

// The plus a press at screen point (sx, sy) takes on element `el`: the side
// nearest the pointer, and only when the point is on that plus. Null otherwise.
export function plusHit(el, cam, sx, sy) {
  const side = nearestSide(el, cam, sx, sy);
  const [px, py] = toScreen(cam, ...plusPoints(el, cam.zoom)[side]);
  return Math.hypot(px - sx, py - sy) <= PLUS_R + 2 ? side : null;
}

// The width handle of a selected sticky: the middle of its right edge.
export const handlePoint = (el) => [el.x + el.w, el.y + el.h / 2];

// The resize handles of a selected shape or section (corners and sides) or
// text box (the two sides), in board units, on the box it is drawn in.
export function resizeHandles(el, box) {
  const { x, y, w, h } = box;
  if (el.type === 'text') return [{ key: 'w', x, y: y + h / 2 }, { key: 'e', x: x + w, y: y + h / 2 }];
  if (!isShape(el) && el.type !== 'section') return [];
  return [
    { key: 'nw', x, y }, { key: 'n', x: x + w / 2, y }, { key: 'ne', x: x + w, y },
    { key: 'e', x: x + w, y: y + h / 2 }, { key: 'se', x: x + w, y: y + h },
    { key: 's', x: x + w / 2, y: y + h }, { key: 'sw', x, y: y + h }, { key: 'w', x, y: y + h / 2 },
  ];
}

// How far the selection frame stands off an element's box, in screen pixels:
// a text box has no edge of its own, so its frame keeps clear of the text
// (issue #43).
export const frameGap = (el) => (el && el.type === 'text' ? TEXT_FRAME_PX : 1);

// A resize handle in screen pixels. A text box's side handles sit on its
// frame, out by frameGap.
export function handleScreen(cam, el, hd) {
  const [x, y] = toScreen(cam, hd.x, hd.y);
  if (el.type !== 'text') return [x, y];
  return [x + (hd.key === 'e' ? 1 : -1) * (frameGap(el) - 1), y];
}

// The handles drawn for my selection, in screen pixels: { kind, x, y } with kind
// 'end' (an arrow's end; `at` is its board point), 'side' (a sticky's width
// handle) or 'resize' (a shape's, section's or text box's square). Only one
// unlocked element I can edit has handles, and none while dragging or editing.
// `s` is drawOverlay's state with `tokens`; `off` gives the element as shown
// (moved or resized). The board uses the same points to keep its floating
// controls off the handles (issue #41).
export function handlePoints(cam, s, off = (el) => el) {
  if (s.selection.size !== 1 || s.drag || !s.canEdit || s.editing) return [];
  const el = s.store.get([...s.selection][0]);
  if (!el || el.locked) return [];
  const at = (kind, p) => { const [x, y] = toScreen(cam, ...p); return { kind, x, y, at: p }; };
  if (el.type === 'arrow') {
    const geo = s.arrowGeo ? s.arrowGeo(el) : null;
    return geo ? [at('end', geo.points[0]), at('end', geo.points[geo.points.length - 1])] : [];
  }
  if (el.type === 'sticky') return [at('side', handlePoint(el))];
  const shown = off(el);
  const box = s.tokens ? drawnBox(shown, s.layout, s.tokens) : shown;
  return resizeHandles(shown, box).map((hd) => {
    const [x, y] = handleScreen(cam, shown, hd);
    return { kind: 'resize', key: hd.key, x, y, at: [hd.x, hd.y] };
  });
}

function screenBox(cam, el, s) {
  const geo = el.type === 'arrow' && s && s.arrowGeo ? s.arrowGeo(el) : null;
  const box = geo ? geo.box : s && s.tokens ? drawnBox(el, s.layout, s.tokens) : el;
  const [x, y] = toScreen(cam, box.x, box.y);
  return { x, y, w: box.w * cam.zoom, h: box.h * cam.zoom };
}

// An arrow's route in screen pixels, stroked in `color`.
function strokeRoute(ctx, cam, points, color, width) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  points.forEach((p, i) => { const [x, y] = toScreen(cam, ...p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.stroke();
  ctx.restore();
}

function endHandle(ctx, cam, p, tokens) {
  const [x, y] = toScreen(cam, ...p);
  ctx.save();
  ctx.fillStyle = tokens.surface;
  ctx.strokeStyle = tokens.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, HANDLE_PX, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// The design system's lock icon (square-lock-02), as canvas paths.
let lockPaths = null;
function lockIcon() {
  if (!lockPaths) {
    const svg = (typeof window !== 'undefined' && window.PanaIcons?.paths['square-lock-02']) || '';
    lockPaths = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => new Path2D(m[1]));
  }
  return lockPaths;
}

// A small lock on the top-right corner of screen box b.
function lockBadge(ctx, b, tokens) {
  const r = LOCK_PX / 2 + 3;
  const cx = b.x + b.w;
  const cy = b.y;
  ctx.save();
  ctx.fillStyle = tokens.surface;
  ctx.strokeStyle = tokens.accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.translate(cx - LOCK_PX / 2, cy - LOCK_PX / 2);
  ctx.scale(LOCK_PX / 24, LOCK_PX / 24);
  ctx.strokeStyle = tokens.text;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const p of lockIcon()) ctx.stroke(p);
  ctx.restore();
}

function tag(ctx, text, x, y, pc, tokens) {
  ctx.save();
  ctx.font = `600 11px ${tokens.font}`;
  const w = ctx.measureText(text).width + 10;
  ctx.fillStyle = pc.fill;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y - 18, w, 16, 4) : ctx.rect(x, y - 18, w, 16);
  ctx.fill();
  if (pc.pana) { ctx.setLineDash([3, 2]); ctx.strokeStyle = pc.solid; ctx.lineWidth = 1; ctx.stroke(); }
  ctx.restore();
  ctx.fillStyle = pc.ink;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 5, y - 10);
}

// A name pill outside the element: its bottom-left at (x, y). Small, quiet
// and rounded: the editor's colour, a hairline lighter edge, a soft shadow.
function pill(ctx, text, x, y, pc, tokens) {
  ctx.save();
  ctx.font = `500 11px ${tokens.font}`;
  const w = Math.ceil(ctx.measureText(text).width) + 14;
  const hgt = 18;
  const path = () => {
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y - hgt, w, hgt, hgt / 2) : ctx.rect(x, y - hgt, w, hgt);
  };
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 1;
  ctx.globalAlpha *= 0.94;
  ctx.fillStyle = pc.fill;
  path();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = pc.pana ? pc.solid : 'rgba(255,255,255,0.22)';
  if (pc.pana) ctx.setLineDash([3, 2]);
  ctx.lineWidth = 1;
  path();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = pc.ink;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 7, y - hgt / 2 + 0.5);
  ctx.restore();
}

// `color` as rgba with alpha `a`; accepts #rgb, #rrggbb and rgb(...).
export function withAlpha(color, a) {
  const c = String(color || '').trim();
  let m = c.match(/^#([0-9a-f]{3})$/i);
  if (m) { const [r, g, b] = m[1].split('').map((h) => parseInt(h + h, 16)); return `rgba(${r},${g},${b},${a})`; }
  m = c.match(/^#([0-9a-f]{6})/i);
  if (m) { const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
  m = c.match(/^rgba?\(([^)]+)\)/i);
  if (m) { const [r, g, b] = m[1].split(',').map((v) => parseFloat(v)); return `rgba(${r},${g},${b},${a})`; }
  return c;
}

// A soft drop shadow under an element, in the editor's colour: offset a
// little down, a wide blur, low opacity, and nothing drawn over the element
// itself (the fill is clipped out; only its shadow shows round it).
function dropShadow(ctx, el, b, color, zoom, width, height) {
  const blur = Math.max(14, Math.min(36, 28 * Math.sqrt(zoom)));
  ctx.save();
  ctx.beginPath();
  ctx.rect(-blur * 4, -blur * 4, width + blur * 8, height + blur * 8);
  const outline = () => {
    if (isShape(el)) shapePath(ctx, el.type, b.x, b.y, b.w, b.h);
    else { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(b.x, b.y, b.w, b.h, Math.min(6, b.w / 4, b.h / 4)) : ctx.rect(b.x, b.y, b.w, b.h); }
  };
  // Everything but the element: rect + outline with even-odd.
  if (isShape(el)) {
    const p = new (globalThis.Path2D || Object)();
    if (p.rect) {
      p.rect(-blur * 4, -blur * 4, width + blur * 8, height + blur * 8);
      if (el.type === 'ellipse') p.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
      else if (el.type === 'diamond') { p.moveTo(b.x + b.w / 2, b.y); p.lineTo(b.x + b.w, b.y + b.h / 2); p.lineTo(b.x + b.w / 2, b.y + b.h); p.lineTo(b.x, b.y + b.h / 2); p.closePath(); }
      else p.rect(b.x, b.y, b.w, b.h);
      ctx.clip(p, 'evenodd');
    }
  } else {
    ctx.rect(b.x, b.y, b.w, b.h);
    ctx.clip('evenodd');
  }
  ctx.shadowColor = withAlpha(color, 0.38);
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.max(4, Math.min(10, 8 * Math.sqrt(zoom)));
  ctx.fillStyle = withAlpha(color, 1);
  outline();
  ctx.fill();
  ctx.restore();
}

// s: { store, selection: Set, held: Map id -> person, drag: {ids, dx, dy, copy} | null,
//      resize: {el} | null (the element at its new size), create: box | null,
//      editing: bool,
//      box: {x, y, w, h} board | null, hover: id | null, showPlus: bool,
//      plusSide: the side whose quick-add plus shows | null, plusOn: bool (the
//      pointer is on that plus, so its preview shows instead),
//      unsaved: Set | null, glow: Map id -> {start ms, person}, now: ms, layout, authorLabel,
//      nameTag(person) -> string, retryingLabel, arrowGeo(el) -> geometry | null,
//      draft: an arrow being drawn | null, dots: {box, anchor} | null,
//      table: the selected table's handles (draw/table.js, drawTableChrome) | null,
//      votes: my dots or the totals (draw/vote.js) | null, voteBox(id) -> screen box | null }
// It returns the handles it drew (handlePoints), so the board can keep its
// floating controls off them.
export function drawOverlay(ctx, cam, width, height, tokens, s) {
  const z = cam.zoom;
  s = { ...s, tokens };
  // The element being resized, drawn at its new size.
  if (s.resize) {
    ctx.save();
    ctx.setTransform(ctx.getTransform().scale(z, z).translate(-cam.x, -cam.y));
    drawElement(ctx, s.resize.el, z, tokens, s.layout, { authorLabel: s.authorLabel });
    ctx.restore();
  }
  // Elements being dragged, drawn where they will land. An Alt-drag leaves
  // them in place; the board draws its see-through copy.
  if (s.drag && !s.drag.copy) {
    // Arrows are not moved here: the scene draws them, following their ends.
    const els = [...s.drag.ids].map((id) => s.store.get(id)).filter((el) => el && el.type !== 'arrow').sort(drawOrder);
    ctx.save();
    ctx.setTransform(ctx.getTransform().scale(z, z).translate(-cam.x + s.drag.dx, -cam.y + s.drag.dy));
    for (const el of els) drawElement(ctx, el, z, tokens, s.layout, { authorLabel: s.authorLabel });
    ctx.restore();
  }
  const off = (el) => {
    if (s.resize && s.resize.el.id === el.id) return s.resize.el;
    return s.drag && !s.drag.copy && s.drag.ids.has(el.id) ? { ...el, x: el.x + s.drag.dx, y: el.y + s.drag.dy } : el;
  };

  // Others' holds. One name per holder, above the box round all they hold.
  const heldTags = [];
  for (const [id, person] of s.held) {
    const el = s.store.get(id);
    if (!el) continue;
    const b = screenBox(cam, off(el), s);
    const pc = personColor(person.color, person.via);
    const color = pc.solid;
    const geo = el.type === 'arrow' && s.arrowGeo ? s.arrowGeo(el) : null;
    ctx.save();
    if (pc.pana) ctx.setLineDash([6, 4]);
    if (geo) strokeRoute(ctx, cam, geo.points, pc.pana ? pc.light : color, 4);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    const g = frameGap(el) + 1;
    if (!geo) ctx.strokeRect(b.x - g, b.y - g, b.w + 2 * g, b.h + 2 * g);
    ctx.restore();
    heldTags.push({ person, box: { x: b.x - g, y: b.y - g - 1, w: b.w + 2 * g, h: b.h + 2 * g } });
  }
  const onScreen = (b) => b.x + b.w > 0 && b.y + b.h > 0 && b.x < width && b.y < height;
  for (const { person, anchor } of groupByPerson(heldTags, onScreen)) {
    tag(ctx, s.nameTag(person), anchor.x, anchor.y, personColor(person.color, person.via), tokens);
  }

  // Who is working on what: a soft drop shadow in the editor's colour under
  // the element, and their name in a small pill above its top-left corner.
  // A deleted element stays as a ghost (its last geometry) and fades out, so
  // the viewer sees who removed it. Several elements of one editor: one pill.
  const glowTags = [];
  for (const [id, g] of s.glow) {
    const live = s.store.get(id);
    const el = live || g.ghost;
    if (!el || s.held.has(id)) continue;
    if (live && g.ghost) continue; // it came back: no ghost over it
    const alpha = glowAlpha(g, s.now, { glowMs: GLOW_MS, ghostMs: GHOST_MS, reduced: !!s.reducedMotion });
    if (alpha <= 0) continue;
    const b = screenBox(cam, off(el), s);
    const pc = personColor(g.person.color, g.person.via);
    const color = pc.pana ? pc.light : pc.solid;
    ctx.save();
    ctx.globalAlpha = alpha;
    const geo = el.type === 'arrow' && s.arrowGeo && !g.ghost ? s.arrowGeo(el) : null;
    if (geo) {
      ctx.shadowColor = withAlpha(color, 0.4);
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      strokeRoute(ctx, cam, geo.points, withAlpha(color, 0.25), 2);
      ctx.shadowColor = 'transparent';
    } else if (el.type !== 'arrow') {
      dropShadow(ctx, el, b, color, z, width, height);
    }
    if (g.ghost && el.type !== 'arrow') {
      ctx.save();
      ctx.setTransform(ctx.getTransform().scale(z, z).translate(-cam.x, -cam.y));
      drawElement(ctx, el, z, tokens, s.layout, { authorLabel: s.authorLabel });
      ctx.restore();
    }
    if (pc.pana && el.type !== 'arrow') {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = pc.solid;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6);
      ctx.restore();
    }
    ctx.restore();
    glowTags.push({ person: g.person, box: b, alpha });
  }
  for (const { person, anchor, alpha } of groupByPerson(glowTags, onScreen)) {
    ctx.save();
    ctx.globalAlpha = alpha;
    pill(ctx, s.nameTag(person), anchor.x, anchor.y - 6, personColor(person.color, person.via), tokens);
    ctx.restore();
  }

  // My selection, as FigJam draws it: a thin blue frame, white squares with
  // a blue edge on the corners and small blue dots on the side middles (the
  // connection points). Several selected: a frame on each and one box round
  // them all with its corner squares.
  const sel = SELECTION_BLUE;
  const boxes = [];
  for (const id of s.selection) {
    const el = s.store.get(id);
    if (!el) continue;
    if (el.type === 'arrow') {
      const geo = s.arrowGeo ? s.arrowGeo(el) : null;
      if (geo) strokeRoute(ctx, cam, geo.points, sel, 2);
      if (geo) boxes.push(screenBox(cam, el, s));
      continue;
    }
    const b = screenBox(cam, off(el), s);
    const g = frameGap(el);
    const fb = { x: b.x - g, y: b.y - g, w: b.w + 2 * g, h: b.h + 2 * g };
    boxes.push(fb);
    ctx.strokeStyle = sel;
    ctx.lineWidth = s.selection.size > 1 ? 1 : 2;
    ctx.strokeRect(fb.x, fb.y, fb.w, fb.h);
  }
  // A lock on each selected locked element; on an arrow, at the end of its box.
  for (const id of s.selection) {
    const el = s.store.get(id);
    if (el && el.locked) lockBadge(ctx, screenBox(cam, el, s), tokens);
  }
  const handles = handlePoints(cam, s, off);
  const only = s.selection.size === 1 ? s.store.get([...s.selection][0]) : null;
  const square = (x, y) => {
    const h = HANDLE_PX + 2;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = sel;
    ctx.lineWidth = 1.5;
    ctx.fillRect(x - h / 2, y - h / 2, h, h);
    ctx.strokeRect(x - h / 2, y - h / 2, h, h);
  };
  const dot = (x, y) => {
    ctx.fillStyle = sel;
    ctx.beginPath();
    ctx.arc(x, y, SELECTION_DOT_R, 0, Math.PI * 2);
    ctx.fill();
  };
  const corners = (b) => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
  if (!s.drag && !s.editing && boxes.length) {
    if (only && only.type !== 'arrow') {
      const b = boxes[0];
      // Resize handles stand where they are drawn; the rest are only marks.
      const keyed = new Map(handles.filter((hd) => hd.kind === 'resize').map((hd) => [hd.key, hd]));
      const cornerKeys = ['nw', 'ne', 'se', 'sw'];
      corners(b).forEach(([x, y], i) => { const hd = keyed.get(cornerKeys[i]); if (hd) square(hd.x, hd.y); else if (only.type !== 'text') square(x, y); });
      const mids = { n: [b.x + b.w / 2, b.y], e: [b.x + b.w, b.y + b.h / 2], s: [b.x + b.w / 2, b.y + b.h], w: [b.x, b.y + b.h / 2] };
      for (const k of ['n', 'e', 's', 'w']) {
        const hd = keyed.get(k);
        if (hd) dot(hd.x, hd.y);
        else if (only.type !== 'text') dot(...mids[k]);
      }
    } else if (boxes.length > 1) {
      const x0 = Math.min(...boxes.map((b) => b.x)); const y0 = Math.min(...boxes.map((b) => b.y));
      const x1 = Math.max(...boxes.map((b) => b.x + b.w)); const y1 = Math.max(...boxes.map((b) => b.y + b.h));
      const gb = { x: x0 - 4, y: y0 - 4, w: x1 - x0 + 8, h: y1 - y0 + 8 };
      ctx.strokeStyle = sel;
      ctx.lineWidth = 2;
      ctx.strokeRect(gb.x, gb.y, gb.w, gb.h);
      for (const [x, y] of corners(gb)) square(x, y);
    }
  }
  for (const hd of handles) {
    if (hd.kind === 'end') { endHandle(ctx, cam, hd.at, { ...tokens, surface: '#FFFFFF', accent: sel }); continue; }
    // A sticky's width handle is the blue dot on its right side.
    if (hd.kind === 'side') dot(hd.x, hd.y);
  }

  // The row and column handles of the one selected table, and the cell being edited.
  if (s.table && !s.drag) drawTableChrome(ctx, cam, tokens, s.table);

  // The Quick-add plus of the hovered sticky or shape: only the side nearest
  // the pointer (s.plusSide). Not on an element someone else holds: a click
  // there could not add anything. While the pointer is on the plus (s.plusOn),
  // the plus gives way to the preview of what a click adds: the plus sits in
  // the gap the joining arrow crosses, and drawn over it the arrow could not be
  // seen (issue #178).
  if (s.showPlus && s.hover && s.plusSide && !s.plusOn && !s.drag && !s.held.has(s.hover)) {
    const el = s.store.get(s.hover);
    if (el && ['sticky', 'rect', 'ellipse', 'diamond'].includes(el.type)) {
      const [px, py] = toScreen(cam, ...plusPoints(el, z)[s.plusSide]);
      ctx.fillStyle = tokens.surface;
      ctx.strokeStyle = tokens.borderStrong;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px, py, PLUS_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = tokens.text;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px - 5, py); ctx.lineTo(px + 5, py);
      ctx.moveTo(px, py - 5); ctx.lineTo(px, py + 5);
      ctx.stroke();
    }
  }

  // The arrow being drawn with the arrow tool.
  if (s.draft && s.arrowGeo) {
    const geo = s.arrowGeo(s.draft);
    if (geo) {
      ctx.save();
      ctx.setTransform(ctx.getTransform().scale(z, z).translate(-cam.x, -cam.y));
      drawElement(ctx, s.draft, z, tokens, s.layout, { geo });
      ctx.restore();
    }
  }

  // The anchor dots of the element an arrow end is over: the one it would
  // attach to is filled.
  if (s.dots) {
    for (const a of ANCHORS) {
      const [x, y] = toScreen(cam, ...anchorPoint(s.dots.box, a));
      ctx.fillStyle = a === s.dots.anchor ? tokens.accent : tokens.surface;
      ctx.strokeStyle = tokens.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, DOT_PX + (a === s.dots.anchor ? 1 : 0), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // The shape or text box being drawn out.
  if (s.create) {
    const c = s.create;
    const [x, y] = toScreen(cam, c.x, c.y);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = tokens.accent;
    ctx.lineWidth = 1.5;
    if (c.type) shapePath(ctx, c.type, x, y, c.w * z, c.h * z);
    else { ctx.beginPath(); ctx.rect(x, y, c.w * z, c.h * z); }
    ctx.stroke();
    ctx.restore();
  }

  // The focus ring of the element whose hidden-list item has the keyboard
  // focus (ui/mirror.js): the focus-ring token, 2 px, a little outside.
  if (s.focus) {
    const [x, y] = toScreen(cam, s.focus.x, s.focus.y);
    ctx.strokeStyle = tokens.focus;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - 5, y - 5, s.focus.w * z + 10, s.focus.h * z + 10, 6);
    else ctx.rect(x - 5, y - 5, s.focus.w * z + 10, s.focus.h * z + 10);
    ctx.stroke();
  }

  // My vote dots while a round runs; every element's total after it ends.
  if (s.votes && s.voteBox) drawVotes(ctx, tokens, s.votes, s.voteBox);

  // The selection box being dragged out.
  if (s.box) {
    const [x, y] = toScreen(cam, s.box.x, s.box.y);
    ctx.fillStyle = tokens.accent;
    ctx.globalAlpha = 0.08;
    ctx.fillRect(x, y, s.box.w * z, s.box.h * z);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = tokens.accent;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, s.box.w * z, s.box.h * z);
  }

  // "Not saved, retrying" on what has not reached the host.
  if (s.unsaved && s.unsaved.size) {
    ctx.font = `600 11px ${tokens.font}`;
    for (const id of s.unsaved) {
      const el = s.store.get(id);
      if (!el) continue;
      const b = screenBox(cam, el, s);
      if (b.x > width || b.y > height || b.x + b.w < 0 || b.y + b.h < 0) continue;
      const text = s.retryingLabel;
      const w = ctx.measureText(text).width + 12;
      const x = b.x + b.w - w;
      const y = b.y + b.h + 4;
      ctx.fillStyle = tokens.surface;
      ctx.strokeStyle = tokens.borderStrong;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y, w, 18, 9) : ctx.rect(x, y, w, 18);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tokens.onTints.red || tokens.text;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + 6, y + 9);
    }
  }
  // Alignment guides while a drag or resize snaps (canvas/snap.js). Drawn last,
  // above everything, and only while the pointer is down.
  const guides = (s.drag && s.drag.guides) || (s.resize && s.resize.guides);
  if (guides) drawGuides(ctx, cam, guides, tokens);
  return handles;
}

export const GUIDE_COLOR = '#0D99FF';

function drawGuides(ctx, cam, guides, tokens) {
  const z = cam.zoom;
  const sx = (x) => Math.round((x - cam.x) * z) + 0.5;
  const sy = (y) => Math.round((y - cam.y) * z) + 0.5;
  const pt = (axis, along, at) => (axis === 'x' ? [sx(at), sy(along)] : [sx(along), sy(at)]);
  ctx.save();
  ctx.strokeStyle = GUIDE_COLOR;
  ctx.fillStyle = GUIDE_COLOR;
  ctx.lineWidth = 1;
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); };
  const cross = ([x, y]) => { line([x - 3, y - 3], [x + 3, y + 3]); line([x - 3, y + 3], [x + 3, y - 3]); };
  const label = (text, x, y) => {
    ctx.font = `600 10px ${tokens.font}`;
    const w = Math.ceil(ctx.measureText(text).width) + 10;
    const h = 16;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x - w / 2, y - h / 2, w, h, 4) : ctx.rect(x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = GUIDE_COLOR;
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.fillStyle = GUIDE_COLOR;
  };
  for (const g of guides) {
    if (g.kind === 'line') {
      // A vertical line for 'x', from the moving box to the farthest match.
      line(pt(g.axis, g.from, g.at), pt(g.axis, g.to, g.at));
      for (const m of new Set(g.marks)) cross(pt(g.axis, m, g.at));
    } else if (g.kind === 'gap') {
      for (const sg of g.segs) {
        // Measured along the axis: from a's end to b's start, across the middle.
        const a = g.axis === 'x' ? [sx(sg.a), sy(sg.at)] : [sx(sg.at), sy(sg.a)];
        const b = g.axis === 'x' ? [sx(sg.b), sy(sg.at)] : [sx(sg.at), sy(sg.b)];
        line(a, b);
        const tick = (p) => (g.axis === 'x' ? line([p[0], p[1] - 4], [p[0], p[1] + 4]) : line([p[0] - 4, p[1]], [p[0] + 4, p[1]]));
        tick(a); tick(b);
        label(String(Math.round(g.size)), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      }
    } else if (g.kind === 'size') {
      // Same width (or height) as a neighbour: a measure under each box.
      for (const bx of g.boxes) {
        const y = g.axis === 'x' ? sy(bx.y + bx.h) + 8 : null;
        const x = g.axis === 'y' ? sx(bx.x + bx.w) + 8 : null;
        const a = g.axis === 'x' ? [sx(bx.x), y] : [x, sy(bx.y)];
        const b = g.axis === 'x' ? [sx(bx.x + bx.w), y] : [x, sy(bx.y + bx.h)];
        line(a, b);
        label(String(Math.round(g.size)), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      }
    }
  }
  ctx.restore();
}
