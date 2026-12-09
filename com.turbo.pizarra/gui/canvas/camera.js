// The camera: pan, zoom, fit, screen <-> board units (whiteboard-frontend.md, section 9).
// A camera is a plain object {x, y, zoom}: (x, y) is the board point at the
// top-left of the view. Functions return a new camera; nothing here touches the DOM.
import { ZOOM_MIN, ZOOM_MAX, ZOOM_STEPS, FIT_MARGIN, PHONE_MIN_ZOOM, PHONE_MARGIN } from '../limits.js';

export function makeCamera(x = 0, y = 0, zoom = 1) {
  return { x, y, zoom: clampZoom(zoom) };
}

export function clampZoom(zoom) {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
}

export function toScreen(cam, bx, by) {
  return [(bx - cam.x) * cam.zoom, (by - cam.y) * cam.zoom];
}

export function toBoard(cam, sx, sy) {
  return [sx / cam.zoom + cam.x, sy / cam.zoom + cam.y];
}

// Move the view by a drag of (dx, dy) screen pixels: the board follows the pointer.
export function panBy(cam, dx, dy) {
  return { ...cam, x: cam.x - dx / cam.zoom, y: cam.y - dy / cam.zoom };
}

// Zoom to `zoom`, keeping the board point under screen point (sx, sy) in place.
export function zoomAt(cam, zoom, sx, sy) {
  const z = clampZoom(zoom);
  const [bx, by] = toBoard(cam, sx, sy);
  return { x: bx - sx / z, y: by - sy / z, zoom: z };
}

// The next zoom step up (dir > 0) or down (dir < 0) from `zoom`.
export function stepZoom(zoom, dir) {
  const eps = 1e-6;
  if (dir > 0) return ZOOM_STEPS.find((s) => s > zoom + eps) ?? ZOOM_MAX;
  return [...ZOOM_STEPS].reverse().find((s) => s < zoom - eps) ?? ZOOM_MIN;
}

// The bounding box {x, y, w, h} of some boxes, or null for none.
export function boundsOf(boxes) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
  }
  return minX === Infinity ? null : { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

// A camera that shows every box with a margin, at most 100%, so a small board is
// not blown up. With no boxes: 100%, with board point (0, 0) in the middle.
export function fit(boxes, vw, vh, margin = FIT_MARGIN) {
  const b = boundsOf(boxes);
  if (!b || vw <= 0 || vh <= 0) return { x: -vw / 2, y: -vh / 2, zoom: 1 };
  const room = (n) => Math.max(1, n - 2 * margin);
  const zoom = clampZoom(Math.min(1, room(vw) / Math.max(b.w, 1), room(vh) / Math.max(b.h, 1)));
  return { x: b.x + b.w / 2 - vw / 2 / zoom, y: b.y + b.h / 2 - vh / 2 / zoom, zoom };
}

// The camera a board opens at on a phone (issue #44): the fit, unless that is
// below `minZoom`, where labels cannot be read. Then it opens at `minZoom`: an
// axis the content fits in is centred, as the fit does; on an axis it does not
// fit, the view starts at the top-left cluster of the content: the box nearest
// the content's top-left corner, pulled back to take in any box beside it that
// the view would cut. Pinching out shows the rest; "Fit" still fits it all.
export function fitReadable(boxes, vw, vh, minZoom = PHONE_MIN_ZOOM, margin = PHONE_MARGIN) {
  const cam = fit(boxes, vw, vh, margin);
  const b = boundsOf(boxes);
  if (!b || vw <= 0 || vh <= 0 || cam.zoom >= minZoom) return cam;
  const zoom = clampZoom(minZoom);
  const w = vw / zoom, h = vh / zoom, pad = margin / zoom;
  let anchor = null, best = Infinity;
  for (const box of boxes) {
    const d = Math.hypot(box.x - b.x, box.y - b.y);
    if (d < best) { best = d; anchor = box; }
  }
  const win = { x: anchor.x - pad, y: anchor.y - pad, w, h };
  let x = anchor.x, y = anchor.y;
  for (const box of boxes) {
    if (!intersects(win, box)) continue;
    x = Math.min(x, box.x);
    y = Math.min(y, box.y);
  }
  return {
    x: b.w + 2 * pad <= w ? b.x + b.w / 2 - w / 2 : x - pad,
    y: b.h + 2 * pad <= h ? b.y + b.h / 2 - h / 2 : y - pad,
    zoom,
  };
}

// The part of the board in view, as a box.
export function viewRect(cam, vw, vh) {
  return { x: cam.x, y: cam.y, w: vw / cam.zoom, h: vh / cam.zoom };
}

export function intersects(a, b) {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

// True when at least one box touches the view ("Back to content" shows otherwise).
export function anyInView(boxes, cam, vw, vh) {
  const r = viewRect(cam, vw, vh);
  return boxes.some((b) => intersects(r, b));
}

// A wheel event: Ctrl or Cmd (and a trackpad pinch, which arrives as Ctrl plus
// wheel) zooms on the pointer; otherwise it pans, sideways with Shift.
export function wheel(cam, e, sx, sy) {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  const dx = (e.deltaX || 0) * unit;
  const dy = (e.deltaY || 0) * unit;
  if (e.ctrlKey || e.metaKey) {
    const factor = Math.exp(-Math.max(-50, Math.min(50, dy)) * 0.01);
    return zoomAt(cam, cam.zoom * factor, sx, sy);
  }
  if (e.shiftKey && !dx) return panBy(cam, -dy, 0);
  return panBy(cam, -dx, -dy);
}

// Two fingers moved from (a0, b0) to (a1, b1), screen points [x, y]: the view
// zooms by how much they spread or closed, and the board point that was
// between them stays between them (so they pan too).
export function pinch(cam, a0, b0, a1, b1) {
  const d0 = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]);
  const d1 = Math.hypot(b1[0] - a1[0], b1[1] - a1[1]);
  const zoom = clampZoom(d0 > 0 && d1 > 0 ? cam.zoom * (d1 / d0) : cam.zoom);
  const [bx, by] = toBoard(cam, (a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2);
  const mx = (a1[0] + b1[0]) / 2;
  const my = (a1[1] + b1[1]) / 2;
  return { x: bx - mx / zoom, y: by - my / zoom, zoom };
}
