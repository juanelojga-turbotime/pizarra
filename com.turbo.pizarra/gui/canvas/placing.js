// The spatial index kept in step with the store (whiteboard-frontend.md,
// section 9). No DOM here.
//
// On every store change, the changed elements and the Arrows attached to them
// are placed again in the grid. They are placed as stored: an Element a Pana
// added that is still waiting for its turn in the staggered reveal (issue #178,
// part A) is in the grid, but not drawn yet. Drawing hides it, not the grid.
import { drawnBox } from './scene.js';
import { arrowGeometry } from './draw/arrow.js';

// A plain element's box from its x, y, w and h, or null when one is missing.
export function boxOf(el) {
  const { x, y, w, h: hh } = el;
  return [x, y, w, hh].every(Number.isFinite) && w > 0 && hh > 0 ? { x, y, w, h: hh } : null;
}

// get(id): the stored element. edited(el): the element with the text being
// typed in its editor, if any (a shape grows as you type). shown(el): the
// element as it is drawn now, or null while it waits for its turn in a reveal.
// Placing never reads `shown`: an empty view there threw inside the store's
// listener, so the rest of the index was never updated (issue #178, part A).
// editing(id): whether the editor is open on arrow `id`, so its label keeps a
// box while it is still empty.
export function makePlacing({ grid, get, edited = (el) => el, shown = edited, editing: isEditing = () => false, layout, tokens }) {
  const looks = typeof tokens === 'function' ? tokens : () => tokens; // the theme may change
  const attached = new Map(); // element id -> Set of arrow ids
  const ends = new Map();     // arrow id -> [element ids]

  // The box element `id` is drawn in when still, or null (arrows have none).
  function elementBox(id) {
    const el = get(id);
    if (!el || el.type === 'arrow') return null;
    return drawnBox(edited(el), layout, looks());
  }

  // An arrow's route, label and box as stored.
  function arrowGeo(el, { editing = false } = {}) {
    return arrowGeometry(edited(el), elementBox, layout, looks(), { editing });
  }

  // The ids changed: place them, and the arrows attached to them, again.
  function update(ids) {
    const place = new Set();
    for (const id of ids) {
      const el = get(id);
      for (const target of ends.get(id) || []) attached.get(target)?.delete(id);
      ends.delete(id);
      if (el && el.type === 'arrow') {
        const targets = [el.from_id, el.to_id].filter(Boolean);
        ends.set(id, targets);
        for (const target of targets) {
          if (!attached.has(target)) attached.set(target, new Set());
          attached.get(target).add(id);
        }
      }
      place.add(id);
      for (const a of attached.get(id) || []) place.add(a);
    }
    for (const id of place) {
      const el = get(id);
      const box = el && (el.type === 'arrow' ? arrowGeo(el, { editing: isEditing(id) })?.box : boxOf(el));
      if (box) grid.set(id, box); else grid.delete(id);
    }
  }

  // What is drawn in board rect `rect`: placed, and shown now.
  const visible = (rect) => [...grid.query(rect)].map((id) => shown(get(id))).filter(Boolean);

  return { update, elementBox, arrowGeo, visible, attached, ends };
}
