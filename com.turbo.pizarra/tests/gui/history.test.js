// Undo and redo (step 8): the inverse of each change for every element type,
// against the store, and the rules for "someone else changed it since".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeStore } from '../../gui/store.js';
import { makeHistory, inverse, clientFields, same } from '../../gui/history.js';
import { insertChange, deleteChange } from '../../gui/tools/table.js';

const text = (s) => ({ s, marks: [] });
const sticky = (id, extra = {}) => ({ id, type: 'sticky', x: 0, y: 0, w: 200, h: 200, z: 'a0', locked: false,
  color: 'yellow', wide: false, text: text(''), show_author: true, ...extra });
const shape = (id, extra = {}) => ({ id, type: 'rect', x: 0, y: 0, w: 200, h: 200, z: 'a1', locked: false,
  fill: 'blue', text: text(''), ...extra });
const textBox = (id, extra = {}) => ({ id, type: 'text', x: 0, y: 0, w: 100, h: 34, z: 'a2', locked: false,
  text: text('hi'), size: 'medium', fixed_width: false, ...extra });
const arrow = (id, extra = {}) => ({ id, type: 'arrow', x: 0, y: 0, w: 1, h: 1, z: 'a3', locked: false,
  from_id: null, to_id: null, from_anchor: null, to_anchor: null, from_point: [0, 0], to_point: [100, 0],
  style: 'straight', label: text(''), ...extra });
const section = (id, extra = {}) => ({ id, type: 'section', x: 0, y: 0, w: 600, h: 400, z: 'a', locked: false,
  name: 'Ideas', color: 'blue', ...extra });
const table = (id, extra = {}) => ({ id, type: 'table', x: 0, y: 0, w: 320, h: 72, z: 'a4', locked: false,
  row_ids: ['r1', 'r2'], col_ids: ['c1', 'c2'], col_widths: {}, cells: { 'r1:c1': text('Name') }, ...extra });

// A store with these elements on the host, and a history over it.
function board(...els) {
  const store = makeStore();
  store.merge(els.map((el) => ({ ...el, version: 1, updated_by: 'me', via: '', deleted: false })));
  const held = new Set();
  const history = makeHistory({ get: (id) => store.get(id), send: (c) => store.apply(c), blocked: (id) => held.has(id) });
  // Someone else's change, arriving from the host.
  let v = 10;
  // My changes reached the host first: what it sends back holds them too.
  const theirs = (el) => {
    store.takeBatch(1e9, 1e9, () => 1);
    store.confirm();
    store.merge([{ ...el, version: ++v, updated_by: 'ana', via: '', deleted: !!el.deleted }]);
  };
  const view = (id) => { const el = store.get(id); return el ? clientFields(el) : null; };
  return { store, history, held, theirs, view };
}

test('undo of a create deletes it; redo brings it back', () => {
  const { store, history } = board();
  history.apply([{ op: 'create', el: sticky('s1') }]);
  assert.ok(store.has('s1'));
  assert.deepEqual(history.undo(), { skipped: false });
  assert.ok(!store.has('s1'));
  assert.deepEqual(history.redo(), { skipped: false });
  assert.equal(store.get('s1').color, 'yellow');
});

test('undo of a set puts back the earlier values, for every element type', () => {
  const els = [sticky('s'), shape('r'), textBox('t'), arrow('a'), section('f'), table('b')];
  const { history, view } = board(...els);
  const sets = {
    s: { color: 'pink', text: text('Hello'), wide: true, w: 400 },
    r: { fill: 'green', x: 50, y: 60, h: 240 },
    t: { size: 'large', fixed_width: true, w: 300 },
    a: { style: 'elbow', label: text('yes'), to_point: [300, 40] },
    f: { name: 'Risks', color: 'red', x: -40 },
    b: { cells: { 'r2:c2': text('Ana') }, col_widths: { c1: 220 }, w: 380 },
  };
  for (const [id, fields] of Object.entries(sets)) history.apply([{ op: 'set', id, fields }]);
  for (let i = 0; i < els.length; i++) history.undo();
  for (const el of els) assert.deepEqual(view(el.id), clientFields(el), el.type);
  for (let i = 0; i < els.length; i++) history.redo();
  assert.equal(view('s').color, 'pink');
  assert.deepEqual(view('b').cells['r2:c2'], text('Ana'));
  assert.equal(view('b').col_widths.c1, 220);
});

test('undo of a delete creates the full element as it was, and its arrows attach again', () => {
  const a = arrow('a', { from_id: 's', from_point: null, from_anchor: 'right' });
  const { store, history, view } = board(sticky('s', { text: text('Keep me'), color: 'green' }), a);
  // As deleteSelection sends it: the arrow's end goes free first, then the delete.
  history.apply([{ op: 'set', id: 'a', fields: { from_id: null, from_anchor: null, from_point: [200, 100] } },
    { op: 'delete', id: 's' }]);
  assert.ok(!store.has('s'));
  history.undo();
  assert.deepEqual(view('s'), clientFields(sticky('s', { text: text('Keep me'), color: 'green' })));
  assert.equal(store.get('a').from_id, 's');
  assert.equal(store.get('a').from_anchor, 'right');
});

test('the inverse of a delete comes first, so the arrow set after it finds its element', () => {
  const step = { entries: [
    { id: 'a', before: arrow('a', { from_id: 's', from_point: null }), after: arrow('a', { from_point: [1, 2] }), ops: [] },
    { id: 's', before: sticky('s'), after: null, ops: [] },
  ] };
  const cur = { a: arrow('a', { from_point: [1, 2] }) };
  const { changes } = inverse(step, (id) => cur[id]);
  assert.deepEqual(changes.map((c) => c.op), ['create', 'set']);
  assert.equal(changes[0].el.id, 's');
  assert.ok(!('version' in changes[0].el) && !('author_name' in changes[0].el));
});

test('lock and unlock undo; an undo on a locked element only unlocks it', () => {
  const { store, history } = board(sticky('s'));
  history.apply([{ op: 'set', id: 's', fields: { x: 99 } }]);
  history.apply([{ op: 'set', id: 's', fields: { locked: true } }]);
  history.undo();
  assert.equal(store.get('s').locked, false);
  history.undo();
  assert.equal(store.get('s').x, 0);
});

test('a field someone else changed since is skipped, the rest is undone', () => {
  const { store, history, theirs } = board(sticky('s'));
  history.apply([{ op: 'set', id: 's', fields: { x: 100, color: 'pink' } }]);
  theirs({ ...store.get('s'), x: 500 });
  assert.deepEqual(history.undo(), { skipped: true });
  assert.equal(store.get('s').x, 500);         // their move stays
  assert.equal(store.get('s').color, 'yellow'); // my colour is undone
});

test('a locked element is skipped, unless the undo is its unlocking', () => {
  const { store, history, theirs } = board(sticky('s'));
  history.apply([{ op: 'set', id: 's', fields: { x: 100 } }]);
  theirs({ ...store.get('s'), locked: true });
  assert.deepEqual(history.undo(), { skipped: true });
  assert.equal(store.get('s').x, 100);
});

test('an element someone else holds is skipped', () => {
  const { store, history, held } = board(sticky('s'));
  history.apply([{ op: 'set', id: 's', fields: { x: 100 } }]);
  held.add('s');
  assert.deepEqual(history.undo(), { skipped: true });
  assert.equal(store.get('s').x, 100);
});

test('undo of a create is skipped if someone changed it since; of a delete, if it is live again', () => {
  const { store, history, theirs } = board(sticky('old'));
  history.apply([{ op: 'create', el: sticky('s') }]);
  theirs({ ...sticky('s'), text: text('Mine now') });
  assert.deepEqual(history.undo(), { skipped: true });
  assert.ok(store.has('s'));

  history.apply([{ op: 'delete', id: 'old' }]);
  theirs({ ...sticky('old'), color: 'red' }); // brought back by someone (a Pana's undo)
  assert.deepEqual(history.undo(), { skipped: true });
  assert.equal(store.get('old').color, 'red');
});

test('an element someone else deleted is skipped', () => {
  const { store, history, theirs } = board(sticky('s'));
  history.apply([{ op: 'set', id: 's', fields: { x: 100 } }]);
  theirs({ ...store.get('s'), deleted: true });
  assert.deepEqual(history.undo(), { skipped: true });
  assert.ok(!store.has('s'));
});

test('a step with nothing left to undo goes on to the one before', () => {
  const { store, history, theirs } = board(sticky('s'));
  history.apply([{ op: 'set', id: 's', fields: { color: 'pink' } }]);
  history.apply([{ op: 'set', id: 's', fields: { x: 100 } }]);
  theirs({ ...store.get('s'), x: 7 });
  assert.deepEqual(history.undo(), { skipped: true }); // x is theirs now
  assert.equal(store.get('s').color, 'pink');
  history.undo();
  assert.equal(store.get('s').color, 'yellow');
  assert.equal(history.undo(), null);
});

test('table rows and columns: insert, delete and move are undone and redone', () => {
  const { store, history, view } = board(table('b', { cells: { 'r1:c1': text('Name'), 'r2:c2': text('Ana') }, col_widths: { c2: 200 } }));
  const before = view('b');
  const ins = { ...insertChange(store.get('b'), 'row', 'r1'), target: 'rN' };
  history.apply([ins]);
  assert.deepEqual(store.get('b').row_ids, ['r1', 'rN', 'r2']);
  history.undo();
  assert.deepEqual(view('b'), before);
  history.redo();
  assert.deepEqual(store.get('b').row_ids, ['r1', 'rN', 'r2']);
  history.undo();

  history.apply([deleteChange(store.get('b'), 'col', 'c2')]);
  assert.deepEqual(store.get('b').col_ids, ['c1']);
  assert.equal(store.get('b').cells['r2:c2'], undefined);
  history.undo();
  assert.deepEqual(view('b'), before); // the column, its cell and its width are back

  history.apply([{ op: 'table', id: 'b', action: 'move_row', target: 'r1', after: 'r2' }]);
  assert.deepEqual(store.get('b').row_ids, ['r2', 'r1']);
  history.undo();
  assert.deepEqual(store.get('b').row_ids, ['r1', 'r2']);
});

test('a deleted row goes back after its old neighbour, even with a new row since', () => {
  const { store, history, theirs } = board(table('b', { row_ids: ['r1', 'r2', 'r3'], cells: { 'r2:c1': text('x') } }));
  history.apply([deleteChange(store.get('b'), 'row', 'r2')]);
  theirs({ ...store.get('b'), row_ids: ['r1', 'rA', 'r3'] }); // someone added a row after r1
  history.undo();
  assert.deepEqual(store.get('b').row_ids, ['r1', 'r2', 'rA', 'r3']);
  assert.deepEqual(store.get('b').cells['r2:c1'], text('x'));
});

test('a row I added is kept if someone wrote in it since', () => {
  const { store, history, theirs } = board(table('b'));
  history.apply([{ ...insertChange(store.get('b'), 'row', 'r2'), target: 'rN' }]);
  theirs({ ...store.get('b'), cells: { ...store.get('b').cells, 'rN:c1': text('theirs') } });
  assert.deepEqual(history.undo(), { skipped: true });
  assert.ok(store.get('b').row_ids.includes('rN'));
});

test('two people typing in different cells: undo touches only my cell', () => {
  const { store, history, theirs } = board(table('b'));
  history.apply([{ op: 'set', id: 'b', fields: { cells: { 'r2:c1': text('mine') } } }]);
  theirs({ ...store.get('b'), cells: { ...store.get('b').cells, 'r2:c2': text('theirs') } });
  assert.deepEqual(history.undo(), { skipped: false });
  assert.equal(store.get('b').cells['r2:c1'], undefined);
  assert.deepEqual(store.get('b').cells['r2:c2'], text('theirs'));
});

test('a group joins changes into one step; within limits how far apart', () => {
  let t = 0;
  const store = makeStore();
  store.merge([{ ...sticky('s'), version: 1 }]);
  const history = makeHistory({ get: (id) => store.get(id), send: (c) => store.apply(c), now: () => t });
  for (const s of ['H', 'He', 'Hel']) history.apply([{ op: 'set', id: 's', fields: { text: text(s) } }], { group: 'edit:1' });
  assert.equal(history.size, 1);
  history.apply([{ op: 'set', id: 's', fields: { x: 1 } }], { group: 'nudge', within: 1000 });
  t = 500;
  history.apply([{ op: 'set', id: 's', fields: { x: 2 } }], { group: 'nudge', within: 1000 });
  t = 2000;
  history.apply([{ op: 'set', id: 's', fields: { x: 3 } }], { group: 'nudge', within: 1000 });
  assert.equal(history.size, 3);
  history.undo();
  assert.equal(store.get('s').x, 2);
  history.undo();
  assert.equal(store.get('s').x, 0);
  history.undo();
  assert.equal(store.get('s').text.s, '');
});

test('a new change clears redo; at most 100 steps are kept', () => {
  const { history } = board(sticky('s'));
  history.apply([{ op: 'set', id: 's', fields: { x: 1 } }]);
  history.undo();
  assert.ok(history.canRedo());
  history.apply([{ op: 'set', id: 's', fields: { x: 2 } }]);
  assert.ok(!history.canRedo());
  for (let i = 0; i < 150; i++) history.apply([{ op: 'set', id: 's', fields: { x: 10 + i } }]);
  assert.equal(history.size, 100);
});

test('undoStep undoes a given step out of order (the delete Toast)', () => {
  const { store, history } = board(sticky('s'), sticky('t'));
  const step = history.apply([{ op: 'delete', id: 's' }]);
  history.apply([{ op: 'set', id: 't', fields: { x: 5 } }]);
  history.undoStep(step);
  assert.ok(store.has('s'));
  assert.equal(store.get('t').x, 5);
  assert.equal(history.undoStep(step), null);
});

test('forget drops refused elements from every step', () => {
  const { history } = board(sticky('s'), sticky('t'));
  history.apply([{ op: 'set', id: 's', fields: { x: 1 } }]);
  history.apply([{ op: 'set', id: 't', fields: { x: 1 } }, { op: 'set', id: 's', fields: { x: 2 } }]);
  history.forget(new Set(['t']));
  assert.equal(history.size, 2);
  history.forget(new Set(['s']));
  assert.equal(history.size, 0);
});

test('forget with latest drops only the newest step for a refused element', () => {
  let at = 0;
  const store = makeStore();
  store.merge([sticky('s')].map((el) => ({ ...el, version: 1, updated_by: 'me', via: '', deleted: false })));
  const history = makeHistory({ get: (id) => store.get(id), send: (c) => store.apply(c), now: () => ++at });
  const first = history.apply([{ op: 'set', id: 's', fields: { x: 1 } }]);
  const second = history.apply([{ op: 'set', id: 's', fields: { x: 2 } }]);
  history.forget(new Set(['s']), { latest: true });
  assert.equal(history.size, 1);
  assert.equal(history.undoStep(second), null);
  assert.equal(first.entries.length, 1);
});

test('a step the delete Toast holds is still found after forget', () => {
  const { store, history } = board(sticky('s'), textBox('t'));
  const step = history.apply([{ op: 'delete', id: 's' }]);
  history.apply([{ op: 'set', id: 't', fields: { x: 5 } }]);
  history.forget(new Set(['t']));
  history.undoStep(step);
  assert.ok(store.has('s'));
});

test('same compares values with keys in any order', () => {
  assert.ok(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }));
  assert.ok(!same({ a: 1 }, { a: 1, b: 2 }));
  assert.ok(same({ a: 1, b: undefined }, { a: 1 }));
});
