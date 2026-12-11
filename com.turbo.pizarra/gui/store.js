// The board in memory (whiteboard-frontend.md, section 6). No DOM here.
//
// Three layers:
//   server   the last copy the host sent of each element, tombstones included;
//   sent     changes in the sync call that is in flight;
//   pending  changes made here and not sent yet.
// What is drawn is the server copy with `sent`, then `pending`, applied on top.
// A change is drawn at once; the host's answer only confirms or refuses it.

import { mergeCells, mergeCellStyles, tableAction } from './tools/table.js';

const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

// A set's fields over an element. A table's `cells` merge per cell, as on the
// server (whiteboard-backend.md, section 7).
function setFields(base, fields) {
  const next = { ...base, ...clone(fields) };
  if (base.type === 'table' && fields.cells) next.cells = mergeCells({ ...next, cells: base.cells }, fields.cells);
  if (base.type === 'table' && 'cell_styles' in fields) {
    next.cell_styles = mergeCellStyles({ ...next, cell_styles: base.cell_styles }, fields.cell_styles);
    if (!Object.keys(next.cell_styles).length) delete next.cell_styles;
  }
  if (base.type === 'table' && fields.font_size === null) delete next.font_size;
  return next;
}

function applyOne(base, change) {
  if (change.op === 'create') return { ...clone(change.el), deleted: false };
  if (change.op === 'delete') return null;
  if (change.op === 'set') return base ? setFields(base, change.fields) : null;
  if (change.op === 'table') return base ? tableAction(base, change) : null;
  return base;
}

export function makeStore() {
  const server = new Map();   // id -> element as the host sent it
  const drawn = new Map();    // id -> live element as drawn here
  let sent = [];              // [{id, change}] in flight
  let pending = [];           // [{id, change}] not sent yet
  const listeners = new Set();

  function idOf(change) {
    return change.op === 'create' ? change.el.id : change.id;
  }

  function recompute(id) {
    const s = server.get(id);
    let el = s && !s.deleted ? s : null;
    for (const p of sent) if (p.id === id) el = applyOne(el, p.change);
    for (const p of pending) if (p.id === id) el = applyOne(el, p.change);
    if (el) drawn.set(id, el);
    else drawn.delete(id);
  }

  function emit(ids) {
    if (!ids.size) return;
    for (const id of ids) recompute(id);
    for (const fn of listeners) fn(ids);
  }

  // Queue one change, folding it into an unsent change of the same element.
  function queue(change) {
    const id = idOf(change);
    let last = -1;
    for (let i = pending.length - 1; i >= 0; i--) if (pending[i].id === id) { last = i; break; }
    const prev = last >= 0 ? pending[last].change : null;
    if (change.op === 'set' && prev && last === pending.length - 1) {
      // Sets of different table cells stay apart, so a refused cell (a table
      // grown too big) never takes another cell's text with it.
      const a = prev.op === 'set' && prev.fields.cells ? Object.keys(prev.fields.cells).sort().join() : null;
      const b = change.fields.cells ? Object.keys(change.fields.cells).sort().join() : null;
      if (prev.op === 'set' && (a === null || b === null || a === b)) {
        const cells = prev.fields.cells && change.fields.cells ? { ...prev.fields.cells, ...clone(change.fields.cells) } : null;
        prev.fields = { ...prev.fields, ...clone(change.fields) };
        if (cells) prev.fields.cells = cells;
        return;
      }
      if (prev.op === 'create') { prev.el = setFields(prev.el, change.fields); return; }
    }
    if (change.op === 'delete' && prev && prev.op === 'create') {
      const known = server.has(id) || sent.some((p) => p.id === id);
      if (!known) { pending = pending.filter((p) => p.id !== id); return; }
    }
    pending.push({ id, change: clone(change) });
  }

  return {
    // Changes made here. Answers nothing; listeners hear the ids at once.
    apply(changes) {
      const ids = new Set();
      for (const c of changes) { queue(c); ids.add(idOf(c)); }
      emit(ids);
    },
    // Elements from the host (a reply's `changes`). A copy only replaces one
    // with a lower board version; pending changes stay on top.
    merge(elements) {
      const ids = new Set();
      for (const el of elements || []) {
        const old = server.get(el.id);
        if (old && old.version > el.version) continue;
        server.set(el.id, el);
        ids.add(el.id);
      }
      emit(ids);
      return ids;
    },
    // A whole board again (get_board pages after a reload): the server copy is
    // replaced; what was sent or pending stays on top.
    replaceAll(elements) {
      const ids = new Set([...server.keys(), ...drawn.keys()]);
      server.clear();
      for (const el of elements) { server.set(el.id, el); ids.add(el.id); }
      emit(ids);
    },
    hasPending: () => pending.length > 0,
    busy: () => pending.length > 0 || sent.length > 0,
    // Takes the next batch to send: the first unsent changes, in order, while
    // they fit. `size(change)` answers its encoded size.
    takeBatch(maxCount, maxBytes, size) {
      const take = [];
      let bytes = 2;
      for (const p of pending) {
        const n = size(p.change) + 1;
        if (take.length && (take.length >= maxCount || bytes + n > maxBytes)) break;
        take.push(p);
        bytes += n;
      }
      pending = pending.slice(take.length);
      sent = take;
      return take.map((p) => p.change);
    },
    // The host answered the call in flight. `refused` is its [{id, code}];
    // a refused change falls back to the server copy.
    confirm(refused = []) {
      const ids = new Set(sent.map((p) => p.id));
      const bad = new Set(refused.map((r) => r.id));
      sent = [];
      if (bad.size) pending = pending.filter((p) => !bad.has(p.id));
      emit(ids);
    },
    // The call in flight failed and will be sent again, first.
    retry() {
      pending = [...sent, ...pending];
      sent = [];
    },
    // The call in flight was refused as a whole: drop it and what followed on
    // the same elements, so the screen shows the host's copy again.
    drop() {
      const ids = new Set(sent.map((p) => p.id));
      sent = [];
      pending = pending.filter((p) => !ids.has(p.id));
      emit(ids);
      return ids;
    },
    // Drop every unsent change to these elements (refused before sending).
    discard(ids) {
      pending = pending.filter((p) => !ids.has(p.id));
      emit(ids);
    },
    // Drop every unsent change (the caller became a viewer).
    dropAll() {
      const ids = new Set([...pending, ...sent].map((p) => p.id));
      pending = [];
      emit(ids);
    },
    unsavedIds() {
      return new Set([...sent, ...pending].map((p) => p.id));
    },
    get: (id) => drawn.get(id),
    server: (id) => server.get(id),
    has: (id) => drawn.has(id),
    all: () => drawn.values(),
    get size() { return drawn.size; },
    // The highest and lowest z key of the live elements.
    zRange() {
      let top = null, bottom = null;
      for (const el of drawn.values()) {
        if (top === null || el.z > top) top = el.z;
        if (bottom === null || el.z < bottom) bottom = el.z;
      }
      return { top, bottom };
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
