// Copy, paste and duplicate (whiteboard-frontend.md, section 13). No DOM here.
//
// Copy keeps the elements in an in-memory clipboard (app.js holds it, so it
// lasts while the tab is open, across boards of this host) and writes their
// text to the system clipboard as plain text. Paste makes new elements from
// the in-memory clipboard, with new ids and new z keys above everything; the
// arrows between them are rewired, and an arrow to an element left out keeps a
// free end where it was drawn.
import { newId as makeId, zAbove } from './ids.js';
import { clientFields } from './history.js';
import { textOf, plain } from './text/model.js';
import { endFields } from './tools/arrow.js';

// The in-memory clipboard: the copied elements, and the plain text written
// with them, to know a paste of that same text for ours.
export function makeClipboard() {
  let items = null;
  let text = null;
  return {
    put(next, written) { items = next; text = written; },
    items: () => items,
    text: () => text,
    get empty() { return !items || !items.length; },
  };
}

const byZ = (a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : 0);

// The elements a copy keeps: `els` (the selection, with each section's
// contents), as a create sends them. An arrow end on an element left out
// becomes a free point where it is drawn: pointOf(arrow, end) answers it.
export function copyItems(els, pointOf) {
  const ids = new Set(els.map((el) => el.id));
  return [...els].sort(byZ).map((el) => {
    const out = clientFields(el);
    if (el.type === 'arrow') {
      for (const end of ['from', 'to']) {
        const target = el[`${end}_id`];
        if (!target || ids.has(target)) continue;
        const p = pointOf(el, end);
        if (p) Object.assign(out, endFields(end, { point: p }));
      }
    }
    return out;
  });
}

// One line of text, for the plain-text copy: new lines and tabs as spaces.
const oneLine = (s) => s.replace(/[\t\r\n]+/g, ' ').trim();

// The plain text a copy writes: each element's text on its own line, top to
// bottom then left to right; a table as rows with its cells split by tabs.
export function plainText(items) {
  const lines = [];
  const sorted = [...items].sort((a, b) => (a.y - b.y) || (a.x - b.x));
  for (const el of sorted) {
    if (el.type === 'table') {
      for (const row of el.row_ids || []) {
        lines.push((el.col_ids || []).map((col) => oneLine(textOf((el.cells || {})[`${row}:${col}`]))).join('\t'));
      }
      continue;
    }
    const s = el.type === 'arrow' ? textOf(el.label) : el.type === 'section' ? (el.name || '') : textOf(el.text);
    if (s.trim()) lines.push(s.replace(/\r\n?/g, '\n'));
  }
  return lines.join('\n');
}

// The box around the items, in board units.
export function boundsOf(items) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const el of items) {
    if (![el.x, el.y, el.w, el.h].every(Number.isFinite)) continue;
    x0 = Math.min(x0, el.x); y0 = Math.min(y0, el.y);
    x1 = Math.max(x1, el.x + el.w); y1 = Math.max(y1, el.y + el.h);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// The creates that paste `items` moved by (dx, dy), with new ids and z keys
// above `top`, in their old order. Answers { changes, ids } (the new ids).
// Arrows go last, so the elements they point at exist first.
export function pasteChanges(items, { top = null, dx = 0, dy = 0, newId = makeId } = {}) {
  const map = new Map(items.map((el) => [el.id, newId()]));
  const r = (v) => Math.round(v);
  let z = top;
  const made = [...items].sort(byZ).map((el) => {
    z = zAbove(z);
    const out = { ...JSON.parse(JSON.stringify(el)), id: map.get(el.id), z, locked: false };
    if (Number.isFinite(out.x)) out.x = r(out.x + dx);
    if (Number.isFinite(out.y)) out.y = r(out.y + dy);
    if (el.type === 'arrow') {
      for (const end of ['from', 'to']) {
        const target = el[`${end}_id`];
        if (target && map.has(target)) out[`${end}_id`] = map.get(target);
        const p = out[`${end}_point`];
        if (!out[`${end}_id`] && Array.isArray(p)) out[`${end}_point`] = [r(p[0] + dx), r(p[1] + dy)];
      }
    }
    return out;
  });
  const order = (el) => (el.type === 'arrow' ? 1 : 0);
  made.sort((a, b) => order(a) - order(b));
  return { changes: made.map((el) => ({ op: 'create', el })), ids: made.map((el) => el.id) };
}

// Pasted text that is not ours, cleaned for one text box: new lines kept,
// tabs as spaces, other control characters dropped.
export function pastedText(s) {
  const clean = String(s || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '');
  return plain(clean);
}
