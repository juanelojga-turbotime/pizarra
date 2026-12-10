// PNG export (whiteboard-frontend.md, section 17; product 6.8). The picture is
// drawn in the browser on a canvas of its own, with the same scene code as the
// board, always in full detail, on the board's background colour, with a
// margin, at 1x or 2x. No grid, no selection, no other people's holds, no Pana
// glow. A voting round's results are drawn when they are on the board. There
// is no call: nothing goes to the host. The parts with no DOM are exported for
// the tests.
//
// The board card thumbnail (issue #116, spec #109) is drawn by the same path
// (drawScene): the whole board fitted into 16:9 at THUMB_W x THUMB_H, always
// with the light theme's tokens (readLightTokens in canvas/tokens.js, given by
// the caller), encoded as WebP, or JPEG where the browser cannot make WebP.
import {
  EXPORT_MARGIN, EXPORT_MAX_SIDE, EXPORT_MAX_PIXELS, SECTION_NAME_PX, SECTION_NAME_GAP_PX,
  THUMB_W, THUMB_H, THUMB_QUALITY,
} from './limits.js';
import { boundsOf } from './canvas/camera.js';
import { drawElement, drawOrder } from './canvas/scene.js';
import { drawVotes } from './canvas/draw/vote.js';

// The box the picture covers, in board units: every element's drawn box, room
// above each section for its name, and the margin. null when there is nothing.
export function exportBounds(els, boxOf) {
  const boxes = [];
  for (const el of els) {
    const b = boxOf(el);
    if (!b) continue;
    boxes.push(b);
    if (el.type === 'section') {
      // The name sits above the frame (draw/section.js), drawn here at zoom 1.
      const room = SECTION_NAME_PX * 1.4 + SECTION_NAME_GAP_PX;
      boxes.push({ x: b.x, y: b.y - room, w: b.w, h: room });
    }
  }
  const b = boundsOf(boxes);
  if (!b) return null;
  return { x: b.x - EXPORT_MARGIN, y: b.y - EXPORT_MARGIN, w: b.w + 2 * EXPORT_MARGIN, h: b.h + 2 * EXPORT_MARGIN };
}

// The scale the picture is drawn at: the one asked for (1 or 2), made smaller
// when the picture would pass EXPORT_MAX_SIDE pixels on a side or
// EXPORT_MAX_PIXELS in all. shrunk: it was made smaller.
export function exportScale(w, h, want) {
  let scale = want;
  scale = Math.min(scale, EXPORT_MAX_SIDE / w, EXPORT_MAX_SIDE / h);
  if (w * h * scale * scale > EXPORT_MAX_PIXELS) scale = Math.min(scale, Math.sqrt(EXPORT_MAX_PIXELS / (w * h)));
  // Rounding up the size must not pass the limits either.
  while (scale > 0 && (Math.ceil(w * scale) > EXPORT_MAX_SIDE || Math.ceil(h * scale) > EXPORT_MAX_SIDE
    || Math.ceil(w * scale) * Math.ceil(h * scale) > EXPORT_MAX_PIXELS)) scale *= 0.999;
  return {
    scale,
    width: Math.max(1, Math.ceil(w * scale)),
    height: Math.max(1, Math.ceil(h * scale)),
    shrunk: scale < want - 1e-9,
  };
}

// The file name: the board's name with the characters files cannot have
// taken out, and ".png".
export function fileName(name) {
  const clean = String(name || '')
    .replace(/[\u0000-\u001f\u007f/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.-]+|[\s.-]+$/g, '')
    .slice(0, 100)
    .trim();
  return `${clean || 'Whiteboard'}.png`;
}

// The box of a thumbnail, in board units: the export box (exportBounds) made
// wider or taller around its centre to the thumbnail's 16:9, so the whole
// board fits with nothing stretched. scale: thumbnail pixels per board unit.
// null when there is nothing.
export function thumbFit(box, width = THUMB_W, height = THUMB_H) {
  if (!box) return null;
  const scale = Math.min(width / box.w, height / box.h);
  const w = width / scale;
  const h = height / scale;
  return { x: box.x - (w - box.w) / 2, y: box.y - (h - box.h) / 2, w, h, scale, width, height };
}

// Draws the picture. els: the elements to draw (any order); opts: {tokens,
// layout, authorLabel, arrowGeo(el), drawnBox(el), placeholder, votes, scale}.
// votes: the totals of an ended round ({totals, top}) or null. Returns
// {canvas, width, height, shrunk}, or null when there is nothing to draw.
export function renderPng(els, opts) {
  const b = exportBounds(els, boxOfFor(opts));
  if (!b) return null;
  const size = exportScale(b.w, b.h, opts.scale);
  const canvas = drawScene(els, b, size, opts);
  return { canvas, ...size };
}

// Draws the board card thumbnail: every element of `els` fitted into 16:9 at
// width x height (THUMB_W x THUMB_H unless given). opts as renderPng, without
// scale and votes; opts.tokens should be the light theme's (readLightTokens).
// Returns {canvas, width, height}, or null for an empty board: no picture,
// not an empty one.
export function renderThumbnail(els, opts, width = THUMB_W, height = THUMB_H) {
  const fit = thumbFit(exportBounds(els, boxOfFor(opts)), width, height);
  if (!fit) return null;
  const canvas = drawScene(els, fit, fit, { ...opts, votes: null });
  return { canvas, width: fit.width, height: fit.height };
}

const boxOfFor = (opts) => (el) => (el.type === 'arrow' ? opts.arrowGeo(el)?.box : opts.drawnBox(el));

// The drawing both pictures share: a canvas of size.width x size.height, the
// body colour, then the elements of box `b` at size.scale pixels per board unit.
// No grid, no selection, no holds, no Pana glow.
function drawScene(els, b, size, opts) {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  // A browser that cannot hold a canvas this large gives no context.
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = opts.tokens.body;
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.setTransform(size.scale, 0, 0, size.scale, -b.x * size.scale, -b.y * size.scale);
  const shown = new Set();
  for (const el of [...els].sort(drawOrder)) {
    shown.add(el.id);
    // Zoom 1 for what depends on the zoom (far-zoom drawing, the section name):
    // always full detail; the pixel scale is in the transform.
    drawElement(ctx, el, 1, opts.tokens, opts.layout, {
      authorLabel: opts.authorLabel, geo: el.type === 'arrow' ? opts.arrowGeo(el) : null,
      placeholder: opts.placeholder,
    });
  }
  if (opts.votes && opts.votes.totals) {
    const byId = new Map(els.map((el) => [el.id, el]));
    drawVotes(ctx, opts.tokens, { mine: null, totals: opts.votes.totals, top: opts.votes.top },
      (id) => (shown.has(id) ? opts.drawnBox(byId.get(id)) : null));
  }
  return canvas;
}

// Encodes a thumbnail: WebP at THUMB_QUALITY, or JPEG at the same quality
// where the browser cannot make WebP (its toBlob then gives a PNG, or
// nothing). Resolves {blob, type}, or null when neither could be made.
export async function encodeThumbnail(canvas) {
  for (const type of ['image/webp', 'image/jpeg']) {
    const blob = await new Promise((resolve) => {
      try {
        canvas.toBlob(resolve, type, THUMB_QUALITY);
      } catch {
        resolve(null);
      }
    });
    if (blob && blob.type === type) return { blob, type };
  }
  return null;
}

// Saves the canvas as a file, through a link with `download`.
export function download(canvas, name) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) { reject(new Error('toBlob')); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.hidden = true;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      resolve(blob);
    }, 'image/png');
  });
}
