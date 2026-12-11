// Quick-add (whiteboard-frontend.md, section 9; GLOSSARY.md): what a click on
// the plus beside a sticky or shape adds. One module for the click and its
// preview, so the see-through preview is always exactly what the click makes:
// an empty copy of the same kind on that side (a sticky of the same colour and
// width, or the same shape, size and fill), joined by an arrow bound to both.
// `at` (a board point, from a drag that ends on empty board) centres the new
// element there instead, and the arrow then takes the sides facing each other.
// No DOM here.
import { neighbour } from './sticky.js';
import { newArrow } from './arrow.js';
import { zAbove } from '../ids.js';

export const OPPOSITE = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' };

// { el, arrow }: the new element and the arrow from `src`'s `side` to it, in
// the last arrow style used. The arrow is above the new element.
export function quickAddParts(store, src, side, at = null, style = 'straight') {
  const n = neighbour(store, src, side);
  const el = at ? { ...n, x: Math.round(at[0] - n.w / 2), y: Math.round(at[1] - n.h / 2) } : n;
  const arrow = newArrow(store, { id: src.id, anchor: at ? null : side }, { id: el.id, anchor: at ? null : OPPOSITE[side] }, style);
  arrow.z = zAbove(el.z);
  return { el, arrow };
}
