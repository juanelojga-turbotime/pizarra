// The sticky tool (whiteboard-frontend.md, section 10; key S). A click places a
// sticky in the last colour used and opens its editor. The tool stays on, so
// a run of stickies is quick; Escape goes back to Select, and one Escape in a
// sticky's editor does it too (issue #45).
import { STICKY_W, STICKY_WIDE_W, STICKY_MIN_H, QUICK_ADD_GAP } from '../limits.js';
import { newId, zAbove } from '../ids.js';
import { plain } from '../text/model.js';

export function newSticky(store, { x, y, color = 'yellow', wide = false }) {
  const w = wide ? STICKY_WIDE_W : STICKY_W;
  return {
    id: newId(), type: 'sticky', x: Math.round(x), y: Math.round(y), w, h: STICKY_MIN_H,
    z: zAbove(store.zRange().top), locked: false, color, wide, text: plain(''), show_author: true,
  };
}

// A sticky centred on board point (bx, by).
export function stickyAt(store, bx, by, opts) {
  const w = opts.wide ? STICKY_WIDE_W : STICKY_W;
  return newSticky(store, { ...opts, x: bx - w / 2, y: by - STICKY_MIN_H / 2 });
}

// The neighbour quick-add makes on one side of `el`: same colour and width.
export const PLUS_TYPES = new Set(['sticky', 'rect', 'ellipse', 'diamond']);
export function neighbour(store, el, side) {
  if (el.type !== 'sticky') {
    const g = QUICK_ADD_GAP;
    const pos = { right: [el.x + el.w + g, el.y], left: [el.x - el.w - g, el.y],
      bottom: [el.x, el.y + el.h + g], top: [el.x, el.y - el.h - g] }[side];
    return { id: newId(), type: el.type, x: Math.round(pos[0]), y: Math.round(pos[1]), w: el.w, h: el.h,
      z: zAbove(store.zRange().top), locked: false, fill: el.fill, text: plain('') };
  }
  const w = el.wide ? STICKY_WIDE_W : STICKY_W;
  const gap = QUICK_ADD_GAP;
  const pos = {
    right: [el.x + el.w + gap, el.y],
    left: [el.x - w - gap, el.y],
    bottom: [el.x, el.y + el.h + gap],
    top: [el.x, el.y - STICKY_MIN_H - gap],
  }[side];
  return newSticky(store, { x: pos[0], y: pos[1], color: el.color, wide: el.wide });
}

// The tool after Escape in the editor of an element of `type`: a sticky made
// with the sticky tool goes back to Select at once, not after three Escapes.
export function toolAfterEscape(tool, type) {
  return tool === 'sticky' && type === 'sticky' ? 'select' : tool;
}
