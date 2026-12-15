// Undo and redo (whiteboard-frontend.md, section 12). No DOM here.
//
// A step is what one action sent: for each element it touched, the element as
// drawn before and after, and the table changes it made. Undo works the inverse
// out from those copies against the board as it is now, so a field someone else
// changed since is left alone:
//   created   -> delete, unless someone changed it since;
//   deleted   -> create of the full element as it was, unless it is live again;
//   set       -> set of the earlier values, field by field (table cells and
//                column widths one by one), only where the field still holds
//                the value this step gave it;
//   table     -> delete what was inserted, insert again what was deleted (after
//                the same neighbour), move back what was moved.
// The inverse goes through the same apply as any change, and what it did
// becomes the step redo undoes in turn, with the same rules.
import { tableAction, splitKey } from './tools/table.js';
import { MAX_UNDO } from './limits.js';

export const MAX_STEPS = MAX_UNDO;
// Fields the server sets: never sent back, never compared. Keep in step with
// SERVER_SET in backend/core/model.py and element_out: a field the host adds
// and this list misses makes every create look changed by someone (#219).
const SERVER = new Set(['version', 'updated_by', 'updated_at', 'via', 'deleted', 'author', 'author_name', 'author_via',
  'author_pana']);
// Fields undo puts back in its own way, not as plain fields.
const OWN = new Set(['id', 'type', 'row_ids', 'col_ids', 'cells', 'col_widths', 'cell_styles', 'font_size']);
// A table's structure, per kind of change.
const AXIS = { row: 'row_ids', col: 'col_ids' };

const clone = (v) => (v === undefined || v === null ? v ?? null : JSON.parse(JSON.stringify(v)));

// Whether two values are the same, keys in any order.
export function same(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => same(a[k], b[k]));
}

// An element as a create sends it: without the fields the server sets.
export function clientFields(el) {
  const out = {};
  for (const [k, v] of Object.entries(el)) if (!SERVER.has(k)) out[k] = clone(v);
  return out;
}

const changeId = (c) => (c.op === 'create' ? c.el.id : c.id);

// Whether `cur` differs from `then` in a field a person can change.
function changedSince(cur, then) {
  return !same(clientFields(cur), clientFields(then));
}

// The table changes that undo the table changes `ops` made, worked out against
// the table as it is now (`cur`), with `before` and `after` the copies around
// them. Answers { changes, skipped, table } where `table` is `cur` with the
// changes applied, so the cells and widths can be put back after them.
function undoTable(id, ops, before, after, cur) {
  const changes = [];
  let skipped = false;
  let table = cur;
  const step = (change) => {
    const next = tableAction(table, change);
    if (next !== table) { changes.push(change); table = next; }
  };
  for (const op of [...ops].reverse()) {
    const [verb, kind] = op.action.split('_');
    const key = AXIS[kind];
    const list = table[key];
    const target = op.target;
    if (verb === 'insert') {
      if (!list.includes(target)) continue;
      // Someone wrote in the new row or column since: keep it.
      const side = kind === 'row' ? 0 : 1;
      const theirs = Object.keys(table.cells || {}).some((k) => splitKey(k)[side] === target
        && !same(table.cells[k], (after.cells || {})[k]));
      if (theirs) { skipped = true; continue; }
      step({ op: 'table', id, action: `delete_${kind}`, target });
    } else if (verb === 'delete') {
      if (list.includes(target)) continue;
      step({ op: 'table', id, action: `insert_${kind}`, target, after: neighbour(before[key], target, list) });
    } else if (verb === 'move') {
      if (!list.includes(target)) { skipped = true; continue; }
      const mine = after[key].indexOf(target);
      const now = list.indexOf(target);
      // Only if it is still after the row or column I put it after.
      if ((mine > 0 ? after[key][mine - 1] : null) !== (now > 0 ? list[now - 1] : null)) { skipped = true; continue; }
      step({ op: 'table', id, action: `move_${kind}`, target, after: neighbour(before[key], target, list) });
    }
  }
  return { changes, skipped, table };
}

// The row or column `target` went after in `order`, among those still in
// `list`; null for the start.
function neighbour(order, target, list) {
  const at = order.indexOf(target);
  for (let i = at - 1; i >= 0; i--) if (order[i] !== target && list.includes(order[i])) return order[i];
  return null;
}

// Per-key put back of a map field (cells, col_widths): a key goes back to its
// value in `before` where it still holds its value in `after`. Answers the
// keys to send (null for a key that was not there) and whether any was skipped.
function undoMap(before = {}, after = {}, cur = {}) {
  const out = {};
  let skipped = false;
  let any = false;
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (same(before[k] ?? null, after[k] ?? null)) continue;
    if (!same(cur[k] ?? null, after[k] ?? null)) { skipped = true; continue; }
    out[k] = clone(before[k] ?? null);
    any = true;
  }
  return { out: any ? out : null, skipped };
}

// The changes that undo one step, against the board as it is now. `get(id)`
// answers the live element as drawn here; `blocked(id)` answers true for an
// element someone else holds. Answers { changes, skipped, skippedIds }, with
// `skippedIds` the elements left, in step order, to name in the Toast.
export function inverse(step, get, blocked = () => false) {
  const changes = [];
  let skipped = false;
  const skippedIds = [];
  const skip = (id) => { skipped = true; if (!skippedIds.includes(id)) skippedIds.unshift(id); };
  // Backwards, so an element comes back before the arrows that point at it,
  // and an arrow goes before the element it points at.
  for (const entry of [...step.entries].reverse()) {
    const { id, before, after } = entry;
    const cur = get(id) || null;
    if (!before && !after) continue;
    if (cur && blocked(id)) { skip(id); continue; }
    if (!before) {
      // Created: delete it, if it is still as I left it.
      if (!cur) continue;
      if (changedSince(cur, after)) { skip(id); continue; }
      changes.push({ op: 'delete', id });
      continue;
    }
    if (!after) {
      // Deleted: bring it back as it was, unless it is live again.
      if (cur) { skip(id); continue; }
      changes.push({ op: 'create', el: clientFields(before) });
      continue;
    }
    if (!cur) { skip(id); continue; }
    const was = skipped;
    skipped = false;
    let table = cur;
    if (entry.ops && entry.ops.length && cur.type === 'table') {
      const t = undoTable(id, entry.ops, before, after, cur);
      changes.push(...t.changes);
      skipped = skipped || t.skipped;
      table = t.table;
    }
    const fields = {};
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (SERVER.has(k) || OWN.has(k) || before[k] === undefined) continue;
      if (same(before[k], after[k])) continue;
      if (!same(cur[k], after[k])) { skipped = true; continue; }
      fields[k] = clone(before[k]);
    }
    if (cur.type === 'table') {
      const cells = undoMap(before.cells, after.cells, table.cells);
      const widths = undoMap(before.col_widths, after.col_widths, table.col_widths);
      skipped = skipped || cells.skipped || widths.skipped;
      if (cells.out) fields.cells = cells.out;
      // A style goes back whole: the keys it did not have are sent as null,
      // since the server merges a cell's style per key.
      const styles = undoMap(before.cell_styles, after.cell_styles, table.cell_styles);
      skipped = skipped || styles.skipped;
      if (styles.out) {
        fields.cell_styles = {};
        for (const [k, v] of Object.entries(styles.out)) {
          if (v === null) { fields.cell_styles[k] = null; continue; }
          const was = (after.cell_styles || {})[k] || {};
          fields.cell_styles[k] = { ...Object.fromEntries(Object.keys(was).map((x) => [x, null])), ...v };
        }
      }
      if ((before.font_size ?? null) !== (after.font_size ?? null)) {
        if ((cur.font_size ?? null) !== (after.font_size ?? null)) skipped = true;
        else fields.font_size = before.font_size ?? null;
      }
      if (widths.out) {
        const w = { ...(table.col_widths || {}) };
        for (const [k, v] of Object.entries(widths.out)) { if (v === null) delete w[k]; else w[k] = v; }
        fields.col_widths = w;
      }
    }
    // A locked element takes only its unlocking.
    if (Object.keys(fields).length && cur.locked && !(Object.keys(fields).length === 1 && fields.locked === false)) {
      skipped = true;
    } else if (Object.keys(fields).length) changes.push({ op: 'set', id, fields });
    if (skipped) skip(id);
    skipped = skipped || was;
  }
  // Creates first, so the sets and arrows that refer to them find them.
  changes.sort((a, b) => (a.op === 'create' ? 0 : 1) - (b.op === 'create' ? 0 : 1));
  return { changes, skipped, skippedIds };
}

// Fields that only place an element: a change of only these is a move.
const PLACE = new Set(['x', 'y', 'z', 'from_point', 'to_point', 'from_anchor', 'to_anchor', 'from_id', 'to_id']);
const TEXT = new Set(['text', 'label', 'cells', 'name']);

// What a step did, for the hint after undo and redo (#218): { what, n, type }.
// `what` is the step's `label` (paste, duplicate) or worked out from its
// copies: new, delete, move, resize, rename, text, lock, unlock or edit. `n`
// counts the elements made, removed or changed; `type` is the element type
// when there is one element.
export function describe(step) {
  const entries = step.entries;
  const made = entries.filter((e) => !e.before && e.after);
  const gone = entries.filter((e) => e.before && !e.after);
  const first = (list) => (list.length === 1 ? (list[0].after || list[0].before).type : null);
  if (step.label) return { what: step.label, n: made.length || entries.length, type: first(made) };
  // A new element, with the arrow ends that moved to it (a quick-add plus).
  if (made.length && !gone.length) return { what: 'new', n: made.length, type: first(made) };
  if (gone.length) return { what: 'delete', n: gone.length, type: first(gone) };
  const keys = new Set();
  for (const e of entries) {
    for (const k of new Set([...Object.keys(e.before), ...Object.keys(e.after)])) {
      if (!SERVER.has(k) && !same(e.before[k], e.after[k])) keys.add(k);
    }
    if (e.ops && e.ops.length) keys.add('cells');
  }
  const only = (set) => keys.size > 0 && [...keys].every((k) => set.has(k));
  const n = entries.length;
  const type = first(entries);
  if (keys.size === 1 && keys.has('locked')) {
    return { what: entries.some((e) => e.after.locked) ? 'lock' : 'unlock', n, type };
  }
  if (keys.size === 1 && keys.has('name')) return { what: 'rename', n, type };
  // A row or column added, removed or moved is a change, not text.
  if (keys.has('row_ids') || keys.has('col_ids')) return { what: 'edit', n, type };
  if ([...keys].some((k) => TEXT.has(k))) return { what: 'text', n, type };
  if (only(PLACE)) return { what: 'move', n, type };
  // A resize changes the size of one element (and moves what is attached).
  const sized = entries.filter((e) => e.before.type !== 'arrow' && (e.before.w !== e.after.w || e.before.h !== e.after.h));
  if (sized.length === 1 && only(new Set([...PLACE, 'w', 'h', 'fixed_width', 'wide']))) {
    return { what: 'resize', n: 1, type: sized[0].before.type };
  }
  if (only(new Set([...PLACE, 'w', 'h']))) return { what: 'move', n, type };
  return { what: 'edit', n, type };
}

// The hint after undo or redo: "Undo: paste, 3 elements", "Undo: new section".
// `did` is what describe() answered; null when there is nothing to say.
export function didText(t, did, redo = false) {
  if (!did) return null;
  const { what, n, type } = did;
  let w;
  if (what === 'paste' || what === 'duplicate') w = n === 1 ? t(`undo.what.${what}One`) : t(`undo.what.${what}`, { n });
  else if (what === 'new') w = n === 1 && type ? t(`undo.what.new.${type}`) : t('undo.what.new', { n });
  else if (what === 'delete') w = n === 1 ? t('undo.what.deleteOne') : t('undo.what.delete', { n });
  else w = t(`undo.what.${what}`);
  return t(redo ? 'undo.redid' : 'undo.did', { what: w });
}

// The history of one open board. `get(id)` answers the live element as drawn;
// `send(changes)` puts changes on the board without recording them.
export function makeHistory({ get, send, blocked = () => false, max = MAX_STEPS, now = () => Date.now() }) {
  let undos = [];
  let redos = [];

  // Applies `changes` and answers the step they made: each element's copy
  // before and after, in the order the changes first touched them.
  function run(changes) {
    const entries = new Map();
    for (const c of changes) {
      const id = changeId(c);
      if (!entries.has(id)) entries.set(id, { id, before: clone(get(id) || null), after: null, ops: [] });
      if (c.op === 'table') entries.get(id).ops.push({ action: c.action, target: c.target, after: c.after ?? null });
    }
    send(changes);
    const out = [];
    for (const e of entries.values()) {
      e.after = clone(get(e.id) || null);
      if (!e.before && !e.after) continue;
      if (e.before && e.after && same(e.before, e.after) && !e.ops.length) continue;
      out.push(e);
    }
    return out.length ? { entries: out } : null;
  }

  // Folds step `b` into step `a`: `a`'s copies before, `b`'s after.
  function fold(a, b) {
    const byId = new Map(a.entries.map((e) => [e.id, e]));
    for (const e of b.entries) {
      const old = byId.get(e.id);
      if (old) { old.after = e.after; old.ops.push(...e.ops); } else { a.entries.push(e); byId.set(e.id, e); }
    }
    a.entries = a.entries.filter((e) => e.before || e.after);
  }

  function push(list, step) {
    list.push(step);
    if (list.length > max) list.splice(0, list.length - max);
  }

  return {
    // A change made here: apply it and record it. Changes with the same
    // `group` one after another (typing in one editor) join one step.
    // With `within`, only while each comes less than that many ms after the
    // last (nudges with the arrow keys). Answers the step, for the delete Toast.
    // `label` names the step for the hint after undo (paste, duplicate).
    apply(changes, { group = null, within = Infinity, label = null } = {}) {
      if (!changes.length) return null;
      const step = run(changes);
      if (!step) return null;
      redos = [];
      step.group = group;
      step.at = now();
      step.label = label;
      const last = undos[undos.length - 1];
      if (group && last && last.group === group && step.at - last.at < within) {
        fold(last, step);
        last.at = step.at;
        last.did = describe(last);
        return last;
      }
      step.did = describe(step);
      push(undos, step);
      return step;
    },
    // Undo the last step. Answers null when there was nothing to undo, else
    // { skipped, skippedIds, did }: whether some of it was left, as someone
    // changed it since, which elements, and what the step did (describe).
    undo() { return replay(undos, redos); },
    // Undo one given step, wherever it is in the list (the delete Toast's
    // Undo, after other steps came on top of it). Null if it is gone.
    undoStep(step) {
      const i = undos.indexOf(step);
      if (i < 0) return null;
      undos.splice(i, 1);
      undos.push(step);
      return replay(undos, redos);
    },
    redo() { return replay(redos, undos); },
    canUndo: () => undos.length > 0,
    canRedo: () => redos.length > 0,
    // Forget every step's part for these elements (a text box that went away
    // empty), and the steps left empty. With `latest`, only the newest step's
    // part for each (the change the server refused). Steps are pruned in
    // place, so a step the delete Toast holds is still found by undoStep.
    forget(ids, { latest = false } = {}) {
      const all = [...undos, ...redos];
      if (latest) {
        for (const id of ids) {
          let newest = null;
          for (const s of all) if (s.entries.some((e) => e.id === id) && (!newest || s.at >= newest.at)) newest = s;
          if (newest) newest.entries = newest.entries.filter((e) => e.id !== id);
        }
      } else {
        for (const s of all) s.entries = s.entries.filter((e) => !ids.has(e.id));
      }
      undos = undos.filter((s) => s.entries.length);
      redos = redos.filter((s) => s.entries.length);
    },
    clear() { undos = []; redos = []; },
    get size() { return undos.length; },
  };

  function replay(from, to) {
    while (from.length) {
      const step = from.pop();
      const { changes, skipped, skippedIds } = inverse(step, get, blocked);
      const done = changes.length ? run(changes) : null;
      // Redo says what the first action did, not what its undo did.
      if (done) { done.group = null; done.at = now(); done.did = step.did || describe(step); push(to, done); }
      // A step with nothing left to undo (someone else undid it all) does not
      // cost a key press: go on to the one before, but say so.
      if (done || skipped) return { skipped, skippedIds, did: done ? done.did : null };
    }
    return null;
  }
}
