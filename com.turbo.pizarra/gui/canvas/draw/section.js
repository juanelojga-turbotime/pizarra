// Drawing a section, and the geometry of its frame and name
// (whiteboard-frontend.md, sections 9 and 10; step 6). A section is a light fill
// (see FILL) with a thin border in its tint's "on" colour, and its name above the
// top-left corner. The name is drawn at a fixed screen size, so it stays
// readable at every zoom. A section is hit only on its border or its name, so
// clicks inside it reach the board and what sits on it. No DOM here.
import { SECTION_NAME_PX, SECTION_NAME_GAP_PX, SECTION_NAME_PAD_PX } from '../../limits.js';

// How a section is filled (issue #43). In the light theme: its tint at 60% of
// the token's strength (18% until 0.12.10, which was faint). In the dark theme:
// the tint's "on" colour at 12%, because some dark tints are opaque greys (blue,
// the default) and a tint at low strength was almost invisible on the dark
// board. The border is the "on" colour, stronger in the dark theme.
export const FILL = { light: { from: 'tint', alpha: 0.6 }, dark: { from: 'on', alpha: 0.12 } };
export const BORDER_ALPHA = { light: 0.55, dark: 0.8 };
export const RADIUS = 8;

export const nameFont = (tokens) => `600 ${SECTION_NAME_PX}px ${tokens.font}`;

// The box of a section's name in board units, above its top-left corner. textW
// is the name's width in screen pixels at nameFont. The box is at least as wide
// as a short word, so an empty name can still be double-clicked.
export function nameBox(el, zoom, textW) {
  const h = (SECTION_NAME_PX + 2 * SECTION_NAME_PAD_PX) / zoom;
  const w = (Math.max(textW, SECTION_NAME_PX * 3) + 2 * SECTION_NAME_PAD_PX) / zoom;
  return { x: el.x, y: el.y - h - SECTION_NAME_GAP_PX / zoom, w: Math.min(w, Math.max(el.w, h)), h };
}

// Whether board point (bx, by) is on the frame's border, within `tol` board
// units of an edge.
export function onBorder(el, bx, by, tol) {
  const inOuter = bx >= el.x - tol && bx <= el.x + el.w + tol && by >= el.y - tol && by <= el.y + el.h + tol;
  const inInner = bx > el.x + tol && bx < el.x + el.w - tol && by > el.y + tol && by < el.y + el.h - tol;
  return inOuter && !inInner;
}

// Whether a box's centre is inside the frame (whiteboard-product.md, section 6.6:
// a sticky half in and half out goes with the section only if its centre is in).
export function centreInside(frame, box) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return cx >= frame.x && cx <= frame.x + frame.w && cy >= frame.y && cy <= frame.y + frame.h;
}

// Whether a point is inside the frame.
export const pointInside = (frame, p) => p[0] >= frame.x && p[0] <= frame.x + frame.w
  && p[1] >= frame.y && p[1] <= frame.y + frame.h;

// The name as drawn: cut with "…" to fit `maxW` screen pixels.
export function fitName(name, maxW, measure) {
  if (measure(name) <= maxW) return name;
  let lo = 0;
  let hi = name.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(`${name.slice(0, mid)}…`) <= maxW) lo = mid; else hi = mid - 1;
  }
  return `${name.slice(0, lo)}…`;
}

// ctx is in board units (scaled by the camera). opts.hideName leaves the name
// out while its field is open; opts.placeholder is drawn, faded, for an empty name.
export function drawSection(ctx, el, zoom, tokens, { hideName = false, placeholder = '' } = {}) {
  const tint = tokens.tints[el.color] || tokens.tints.blue;
  const ink = tokens.onTints[el.color] || tokens.onTints.blue || tokens.text;
  const theme = tokens.dark ? 'dark' : 'light';
  const fill = FILL[theme];
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(el.x, el.y, el.w, el.h, RADIUS); else ctx.rect(el.x, el.y, el.w, el.h);
  // Alphas are relative to the one the caller set, so a see-through copy
  // (an Alt-drag, issue #178) stays see-through.
  const base = ctx.globalAlpha;
  ctx.globalAlpha = base * fill.alpha;
  ctx.fillStyle = fill.from === 'on' ? ink : tint;
  ctx.fill();
  ctx.globalAlpha = base * BORDER_ALPHA[theme];
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5 / zoom;
  ctx.stroke();
  ctx.globalAlpha = base;
  if (hideName) return;
  // The name, at a fixed screen size: drawn in screen pixels from the corner.
  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.scale(1 / zoom, 1 / zoom);
  ctx.font = nameFont(tokens);
  const maxW = Math.max(0, el.w * zoom - 2 * SECTION_NAME_PAD_PX);
  const text = fitName(el.name || placeholder, maxW, (s) => ctx.measureText(s).width);
  ctx.fillStyle = el.name ? tokens.text : tokens.textSecondary;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, SECTION_NAME_PAD_PX, -SECTION_NAME_GAP_PX - SECTION_NAME_PAD_PX - SECTION_NAME_PX * 0.2);
  ctx.restore();
}
