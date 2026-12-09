// The arrow tool (whiteboard-frontend.md, section 10; key A) and the changes an
// arrow's ends make. Drag from an element or from empty board; anchor dots show
// on the element under the pointer. An end let go on a dot attaches to that
// side; let go elsewhere on an element, it attaches with no side, and the side
// facing the other end is used (canvas/route.js); on empty board it stays
// free. Then the tool goes back to Select. No DOM here.
import { newId, zAbove } from '../ids.js';
import { plain } from '../text/model.js';
import { nearestAnchor, anchorPoint } from '../canvas/route.js';
import { MAX_POS, MAX_SIZE } from '../limits.js';

// A free end stays on the board the server accepts.
const onBoard = (v) => Math.max(-MAX_POS, Math.min(MAX_POS, v));

// Arrows attach to every element but another arrow and a locked one (tables
// too, once they exist). A section takes an arrow only near its border
// (ui/board.js, endAt), so arrows can still be drawn inside it.
export const attachable = (el) => !!el && el.type !== 'arrow' && !el.locked;

// The end an arrow gets at board point (bx, by): attached to `target` (the
// element under the point, with its drawn box), or free there. Within `snap`
// board units of an anchor dot, the end takes that side. An end cannot attach
// to the element the other end is on (`otherId`).
export function endAt(target, box, bx, by, otherId = null, snap = 0) {
  if (target && box && attachable(target) && target.id !== otherId) {
    const near = nearestAnchor(box, bx, by);
    const [ax, ay] = anchorPoint(box, near);
    return { id: target.id, anchor: Math.hypot(ax - bx, ay - by) <= snap ? near : null };
  }
  return { point: [Math.round(bx), Math.round(by)] };
}

// The fields one end (`from` or `to`) stores.
export function endFields(which, end) {
  return end.id
    ? { [`${which}_id`]: end.id, [`${which}_anchor`]: end.anchor || null, [`${which}_point`]: null }
    : { [`${which}_id`]: null, [`${which}_anchor`]: null, [`${which}_point`]: end.point.map(onBoard) };
}

// An arrow's own box: the box around its route, as last drawn by the person who
// wrote it. Drawing never reads it; the grid, fitting and the server do. It is
// kept within the server's limits, so a very long arrow is still saved.
export function boxFields(box) {
  const size = (v) => Math.min(MAX_SIZE, Math.max(1, Math.round(v)));
  return { x: onBoard(Math.round(box.x)), y: onBoard(Math.round(box.y)), w: size(box.w), h: size(box.h) };
}

export function newArrow(store, from, to, style = 'straight') {
  return {
    id: newId(), type: 'arrow', x: 0, y: 0, w: 1, h: 1,
    z: zAbove(store.zRange().top), locked: false,
    ...endFields('from', from), ...endFields('to', to), style, label: plain(''),
  };
}

// An arrow moved by (dx, dy): its free ends move, its attached ends stay on
// their elements. `only` (a Set of ends) limits it to those ends: a moved
// section carries the free ends inside its frame only (step 6).
export function movedArrow(el, dx, dy, round = true, only = null) {
  const r = round ? Math.round : (v) => v;
  const out = {};
  for (const end of ['from', 'to']) {
    if (only && !only.has(end)) continue;
    const p = el[`${end}_point`];
    if (!el[`${end}_id`] && Array.isArray(p)) out[`${end}_point`] = [onBoard(r(p[0] + dx)), onBoard(r(p[1] + dy))];
  }
  return out;
}

// The `set`s that leave a free end on every live arrow attached to the
// elements in `gone` (a delete): each end stays where it was drawn. pointOf(arrow,
// end) answers that point, or null. Arrows in `gone` themselves, and those
// `skip(arrow)` answers true for, are left alone.
export function freeEnds(arrows, gone, pointOf, skip = () => false) {
  const changes = [];
  for (const a of arrows) {
    if (a.type !== 'arrow' || gone.has(a.id) || skip(a)) continue;
    const fields = {};
    for (const end of ['from', 'to']) {
      if (!gone.has(a[`${end}_id`])) continue;
      const p = pointOf(a, end);
      if (p) Object.assign(fields, endFields(end, { point: p }));
    }
    if (Object.keys(fields).length) changes.push({ op: 'set', id: a.id, fields });
  }
  return changes;
}
