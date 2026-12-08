// The overlay layer (pizarra-frontend.md, section 9): my selection and its
// handles, the box being dragged out, other people's holds (a 2 px border in
// their colour and a name tag), the quick-add buttons, elements being dragged,
// the "Not saved, retrying" mark, and the Pana glow.
import { HANDLE_PX, GLOW_MS, QUICK_ADD_GAP } from '../limits.js';
import { toScreen } from './camera.js';
import { drawSticky } from './draw/sticky.js';
import { byZ } from './scene.js';

const SIDES = ['right', 'bottom', 'left', 'top'];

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
export function nearPluses(el, cam, sx, sy) {
  const [x, y] = toScreen(cam, el.x, el.y);
  const m = plusReach(cam.zoom);
  return sx >= x - m && sx <= x + el.w * cam.zoom + m && sy >= y - m && sy <= y + el.h * cam.zoom + m;
}

// The width handle of a selected sticky: the middle of its right edge.
export const handlePoint = (el) => [el.x + el.w, el.y + el.h / 2];

function screenBox(cam, el) {
  const [x, y] = toScreen(cam, el.x, el.y);
  return { x, y, w: el.w * cam.zoom, h: el.h * cam.zoom };
}

function tag(ctx, text, x, y, color, tokens) {
  ctx.font = `600 11px ${tokens.font}`;
  const w = ctx.measureText(text).width + 10;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y - 18, w, 16, 4) : ctx.rect(x, y - 18, w, 16);
  ctx.fill();
  ctx.fillStyle = tokens.surface;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 5, y - 10);
}

// s: { store, selection: Set, held: Map id -> person, drag: {ids, dx, dy} | null,
//      box: {x, y, w, h} board | null, hover: id | null, showPlus: bool,
//      unsaved: Set | null, glow: Map id -> start ms, now: ms, layout, authorLabel,
//      nameTag(person) -> string, retryingLabel }
export function drawOverlay(ctx, cam, width, height, tokens, s) {
  const z = cam.zoom;
  // Elements being dragged, drawn where they will land.
  if (s.drag) {
    const els = [...s.drag.ids].map((id) => s.store.get(id)).filter(Boolean).sort(byZ);
    ctx.save();
    ctx.setTransform(ctx.getTransform().scale(z, z).translate(-cam.x + s.drag.dx, -cam.y + s.drag.dy));
    for (const el of els) drawSticky(ctx, el, z, tokens, s.layout, { authorLabel: s.authorLabel });
    ctx.restore();
  }
  const off = (el) => (s.drag && s.drag.ids.has(el.id) ? { ...el, x: el.x + s.drag.dx, y: el.y + s.drag.dy } : el);

  // Others' holds.
  for (const [id, person] of s.held) {
    const el = s.store.get(id);
    if (!el) continue;
    const b = screenBox(cam, off(el));
    const color = tokens.onTints[person.color] || tokens.accent;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4);
    tag(ctx, s.nameTag(person), b.x - 2, b.y - 3, color, tokens);
  }

  // The Pana glow.
  for (const [id, start] of s.glow) {
    const el = s.store.get(id);
    const t = (s.now - start) / GLOW_MS;
    if (!el || t >= 1) continue;
    const b = screenBox(cam, el);
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.shadowColor = tokens.accent;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = tokens.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6);
    ctx.restore();
  }

  // My selection.
  ctx.strokeStyle = tokens.accent;
  ctx.lineWidth = 2;
  for (const id of s.selection) {
    const el = s.store.get(id);
    if (!el) continue;
    const b = screenBox(cam, off(el));
    ctx.strokeRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2);
  }
  if (s.selection.size === 1 && !s.drag && s.canEdit) {
    const el = s.store.get([...s.selection][0]);
    if (el && el.type === 'sticky') {
      const [hx, hy] = toScreen(cam, ...handlePoint(el));
      ctx.fillStyle = tokens.surface;
      ctx.beginPath();
      ctx.arc(hx, hy, HANDLE_PX, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Quick-add pluses on the hovered sticky.
  // Not on a sticky someone else holds: a click there could not add anything.
  if (s.showPlus && s.hover && !s.drag && !s.held.has(s.hover)) {
    const el = s.store.get(s.hover);
    if (el && el.type === 'sticky') {
      for (const side of SIDES) {
        const [px, py] = toScreen(cam, ...plusPoints(el, z)[side]);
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
  }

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
      const b = screenBox(cam, el);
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
}
