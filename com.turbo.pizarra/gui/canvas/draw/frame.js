// Where each element's text sits and how big the element is drawn
// (whiteboard-frontend.md, sections 9 and 11). Pure geometry, shared by the
// canvas, the editor, hit testing and the tools; no DOM, so `node --test` runs it.
//
// A frame is {x, y, w, h, fonts, size, lineH, align, valign} in board units: the
// text is laid out in width `w` (Infinity for a text box that grows sideways)
// and placed in the box x, y, w, h, at the top or in the middle.
import {
  STICKY_PAD, STICKY_FONT, STICKY_LINE, SHAPE_PAD, TEXT_SMALL, TEXT_MEDIUM, TEXT_LARGE,
} from '../../limits.js';
import { fontsFor } from '../../text/layout.js';

export const SHAPES = ['rect', 'ellipse', 'diamond'];
export const isShape = (el) => SHAPES.includes(el?.type);
export const hasText = (el) => el && (el.type === 'sticky' || el.type === 'text' || isShape(el));
export const TEXT_SIZES = { small: TEXT_SMALL, medium: TEXT_MEDIUM, large: TEXT_LARGE };
export const lineHeight = (size) => size * STICKY_LINE;

// How much of a shape's box holds text: all of a rectangle, the square inside
// an ellipse (w/√2), the square inside a diamond (w/2), less the padding.
const SHAPE_SHARE = { rect: 1, ellipse: Math.SQRT1_2, diamond: 0.5 };
const shapePad = (type) => (type === 'rect' ? SHAPE_PAD : SHAPE_PAD / 2);

export function shapeArea(type, w, h) {
  const k = SHAPE_SHARE[type] || 1;
  const p = shapePad(type);
  const aw = Math.max(1, w * k - 2 * p);
  const ah = Math.max(1, h * k - 2 * p);
  return { x: (w - aw) / 2, y: (h - ah) / 2, w: aw, h: ah };
}

// The smallest height a shape needs for `textH` of text: a shape grows in
// height when its text does not fit (whiteboard-product.md, section 6.3).
export function shapeNeed(type, textH) {
  const k = SHAPE_SHARE[type] || 1;
  return Math.ceil((textH + 2 * shapePad(type)) / k);
}

export function textFrame(el, family, h = el.h) {
  if (el.type === 'sticky') {
    const size = STICKY_FONT;
    return { x: el.x + STICKY_PAD, y: el.y + STICKY_PAD, w: Math.max(1, el.w - 2 * STICKY_PAD), h: Math.max(1, h - 2 * STICKY_PAD),
      size, lineH: lineHeight(size), fonts: fontsFor(size, family), align: 'left', valign: 'top' };
  }
  if (isShape(el)) {
    const size = STICKY_FONT;
    const a = shapeArea(el.type, el.w, h);
    return { x: el.x + a.x, y: el.y + a.y, w: a.w, h: a.h, size, lineH: lineHeight(size), fonts: fontsFor(size, family),
      align: 'center', valign: 'middle' };
  }
  const size = TEXT_SIZES[el.size] || TEXT_MEDIUM;
  return { x: el.x, y: el.y, w: el.fixed_width ? Math.max(1, el.w) : Infinity, h, size, lineH: lineHeight(size),
    fonts: fontsFor(size, family), align: 'left', valign: 'top' };
}

// The size a text box takes for its laid-out text: as wide as its longest line
// (at least half a letter, so an empty box still shows the caret) unless its
// width is fixed, and as tall as its lines.
export function textBoxSize(el, laid) {
  const size = TEXT_SIZES[el.size] || TEXT_MEDIUM;
  const w = el.fixed_width ? el.w : Math.max(Math.ceil(size / 2), Math.ceil(laid.width + 1));
  return { w, h: Math.ceil(laid.lines.length * lineHeight(size)) };
}

// Where the first line starts, from the top of the frame.
export function textTop(frame, laid) {
  const textH = laid.lines.length * frame.lineH;
  return frame.valign === 'middle' ? frame.y + Math.max(0, (frame.h - textH) / 2) : frame.y;
}

// Where a line starts, from the left of the frame.
export function lineLeft(frame, line) {
  return frame.align === 'center' && Number.isFinite(frame.w) ? frame.x + (frame.w - line.w) / 2 : frame.x;
}

// The link under board point (bx, by), or null.
export function linkHit(frame, laid, bx, by) {
  const top = textTop(frame, laid);
  const i = Math.floor((by - top) / frame.lineH);
  const line = laid.lines[i];
  if (!line) return null;
  const left = lineLeft(frame, line) + line.x;
  const run = line.runs.find((r) => r.href && bx >= left + r.x && bx <= left + r.x + r.w);
  return run ? run.href : null;
}

// A box resized by dragging handle `key` ('n', 'ne', ... 'w') by (dx, dy) board
// units. Sides never go below `min`; the opposite side stays put. With
// `keepRatio` (Shift, on a corner) the box keeps its proportions. With
// `fromCentre` (Alt) the centre stays put instead, and the two combine.
export function resizeBox(box, key, dx, dy, min, keepRatio = false, fromCentre = false) {
  let { x, y, w, h } = box;
  const right = x + w;
  const bottom = y + h;
  // From the centre (Alt, issue #178), the opposite side moves by the same
  // amount: twice the growth, and the centre stays put.
  const k2 = fromCentre ? 2 : 1;
  if (key.includes('e')) w = Math.max(min, w + k2 * dx);
  if (key.includes('w')) w = Math.max(min, w - k2 * dx);
  if (key.includes('s')) h = Math.max(min, h + k2 * dy);
  if (key.includes('n')) h = Math.max(min, h - k2 * dy);
  if (keepRatio && key.length === 2 && box.w > 0 && box.h > 0) {
    const k = Math.max(w / box.w, h / box.h);
    w = Math.max(min, box.w * k);
    h = Math.max(min, box.h * k);
  }
  if (fromCentre) {
    if (key.includes('e') || key.includes('w')) x = box.x + box.w / 2 - w / 2;
    if (key.includes('n') || key.includes('s')) y = box.y + box.h / 2 - h / 2;
  } else {
    if (key.includes('w')) x = right - w;
    if (key.includes('n')) y = bottom - h;
  }
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}
