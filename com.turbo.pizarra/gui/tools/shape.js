// The shape tools (whiteboard-frontend.md, section 10; keys R, O and D). A click
// places a 200 by 200 shape centred on the pointer; a drag draws its box (Shift
// keeps a square). The new shape takes the last fill picked for a shape, first
// blue, and its editor opens. Then the tool goes back to Select.
import { SHAPE_W, SHAPE_H, SHAPE_MIN } from '../limits.js';
import { newId, zAbove } from '../ids.js';
import { plain } from '../text/model.js';

export const SHAPE_TOOLS = { rect: 'rect', ellipse: 'ellipse', diamond: 'diamond' };

export function newShape(store, type, box, fill = 'blue') {
  return {
    id: newId(), type, x: Math.round(box.x), y: Math.round(box.y),
    w: Math.max(SHAPE_MIN, Math.round(box.w)), h: Math.max(SHAPE_MIN, Math.round(box.h)),
    z: zAbove(store.zRange().top), locked: false, fill, text: plain(''),
  };
}

// The box a click (no drag) or a drag from (x0, y0) to (x1, y1) makes.
export function shapeBox(x0, y0, x1, y1, square = false) {
  if (x1 === null) return { x: x0 - SHAPE_W / 2, y: y0 - SHAPE_H / 2, w: SHAPE_W, h: SHAPE_H };
  let w = Math.abs(x1 - x0);
  let h = Math.abs(y1 - y0);
  if (square) { w = Math.max(w, h); h = w; }
  w = Math.max(SHAPE_MIN, w);
  h = Math.max(SHAPE_MIN, h);
  return { x: x1 < x0 ? x0 - w : x0, y: y1 < y0 ? y0 - h : y0, w, h };
}
