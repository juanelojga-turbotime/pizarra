// The section tool (whiteboard-frontend.md, section 10; key F), "Create section"
// from a selection, and what a section carries when it moves (step 6). A drag
// draws the frame; a click places one 600 by 400, centred on the pointer. The
// new section takes the last colour picked for a section, blue at first, and
// its name field opens. Then the tool goes back to Select. No DOM here.
import { SECTION_W, SECTION_H, SECTION_MIN, SECTION_PAD } from '../limits.js';
import { newId, zAbove } from '../ids.js';
import { centreInside, pointInside } from '../canvas/draw/section.js';
import { boundsOf } from '../canvas/camera.js';

export function newSection(store, box, color = 'blue', name = '') {
  return {
    id: newId(), type: 'section', x: Math.round(box.x), y: Math.round(box.y),
    w: Math.max(SECTION_MIN, Math.round(box.w)), h: Math.max(SECTION_MIN, Math.round(box.h)),
    z: zAbove(store.zRange().top), locked: false, name, color,
  };
}

// The box a click (x1 null) or a drag from (x0, y0) to (x1, y1) makes.
export function sectionBox(x0, y0, x1, y1) {
  if (x1 === null) return { x: x0 - SECTION_W / 2, y: y0 - SECTION_H / 2, w: SECTION_W, h: SECTION_H };
  const w = Math.max(SECTION_MIN, Math.abs(x1 - x0));
  const h = Math.max(SECTION_MIN, Math.abs(y1 - y0));
  return { x: x1 < x0 ? x0 - w : x0, y: y1 < y0 ? y0 - h : y0, w, h };
}

// The frame "Create section" draws around boxes: their bounds and SECTION_PAD
// on every side.
export function sectionAround(boxes) {
  const b = boundsOf(boxes);
  return { x: b.x - SECTION_PAD, y: b.y - SECTION_PAD, w: b.w + 2 * SECTION_PAD, h: b.h + 2 * SECTION_PAD };
}

// What moves with the sections in `frames` when they are dragged or nudged
// (whiteboard-frontend.md, section 10): every element whose centre is inside a
// frame when the move starts, and the free arrow ends inside one. Sections are
// never contents (they do not sit inside each other in the MVP), and attached
// arrow ends follow their elements by themselves.
//   els: the board's live elements; boxOf(el): its drawn box;
//   skip(el): true for what may not move (locked, held by someone else).
// Answers { ids: Set of element ids, ends: Map arrow id -> Set of ends ('from', 'to') }.
export function contentsOf(frames, els, boxOf, skip = () => false) {
  const ids = new Set();
  const ends = new Map();
  if (!frames.length) return { ids, ends };
  for (const el of els) {
    if (el.type === 'section' || skip(el)) continue;
    if (el.type === 'arrow') {
      const free = new Set();
      for (const end of ['from', 'to']) {
        const p = el[`${end}_point`];
        if (!el[`${end}_id`] && Array.isArray(p) && frames.some((f) => pointInside(f, p))) free.add(end);
      }
      if (free.size) { ids.add(el.id); ends.set(el.id, free); }
      continue;
    }
    const box = boxOf(el);
    if (box && frames.some((f) => centreInside(f, box))) ids.add(el.id);
  }
  return { ids, ends };
}
