// Undo fixes from the 15 Dec 2026 test (issues #219, #218, #99): undo alone on
// a board after the host echoed my own changes back, paste and duplicate as
// one step, and every section change undone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeStore } from '../../gui/store.js';
import { readFileSync } from 'node:fs';
import { makeHistory, clientFields, didText } from '../../gui/history.js';
import { makeT } from '../../gui/i18n.js';
import { pasteChanges, copyItems } from '../../gui/clipboard.js';

const text = (s) => ({ s, marks: [] });
const sticky = (id, extra = {}) => ({ id, type: 'sticky', x: 0, y: 0, w: 200, h: 200, z: 'a0', locked: false,
  color: 'yellow', wide: false, text: text(''), show_author: true, ...extra });
const section = (id, extra = {}) => ({ id, type: 'section', x: 0, y: 0, w: 600, h: 400, z: 'a', locked: false,
  name: 'Ideas', color: 'blue', ...extra });
const arrow = (id, extra = {}) => ({ id, type: 'arrow', x: 0, y: 0, w: 1, h: 1, z: 'a3', locked: false,
  from_id: null, to_id: null, from_anchor: null, to_anchor: null, from_point: [0, 0], to_point: [100, 0],
  style: 'straight', label: text(''), ...extra });

// The fields the host adds to an element it stores (backend core/changes.py,
// _create; core/model.py, element_out).
const hostFields = (version) => ({ author: 'u-me', author_name: 'Me', author_via: '', author_pana: '',
  version, updated_by: 'u-me', via: '' });

// A board where I am alone: what I send reaches the host, and the host sends
// it back as it stores it, the way sync.js merges a reply.
function alone(...els) {
  const store = makeStore();
  let v = 1;
  store.merge(els.map((el) => ({ ...el, ...hostFields(v), deleted: false })));
  const history = makeHistory({ get: (id) => store.get(id), send: (c) => store.apply(c) });
  const server = new Map(els.map((el) => [el.id, { ...el, ...hostFields(v), deleted: false }]));
  // One sync call: send what is pending, store it as the host does, echo it.
  const sync = () => {
    const sent = store.takeBatch(1e9, 1e9, () => 1);
    v += 1;
    const out = [];
    for (const c of sent) {
      const id = c.op === 'create' ? c.el.id : c.id;
      const old = server.get(id);
      let el;
      if (c.op === 'create') {
        const keep = old ? { author: old.author, author_name: old.author_name, author_via: old.author_via,
          author_pana: old.author_pana } : {};
        el = { ...c.el, ...hostFields(v), ...keep, deleted: false };
      } else if (c.op === 'delete') el = { ...old, version: v, deleted: true };
      else el = { ...old, ...c.fields, version: v, deleted: false };
      server.set(id, el);
      out.push(el);
    }
    store.merge(out);
    store.confirm();
  };
  return { store, history, sync };
}

// ---- #219: alone on the board, undo never says someone changed it ----

test('#219: undo of a create after the host echoed it is not skipped', () => {
  const { store, history, sync } = alone();
  history.apply([{ op: 'create', el: sticky('s1') }]);
  sync();
  assert.equal(history.undo().skipped, false);
  assert.ok(!store.has('s1'));
});

test('#219: redo of a deleted create after the echo is not skipped', () => {
  const { store, history, sync } = alone(sticky('s1'));
  history.apply([{ op: 'delete', id: 's1' }]);
  sync();
  assert.equal(history.undo().skipped, false);
  sync();
  assert.ok(store.has('s1'));
  assert.deepEqual(history.undo(), null);
  assert.equal(history.redo().skipped, false);
  sync();
  assert.ok(!store.has('s1'));
});

test('#219: a move, a text edit and a create, each echoed, all undo without a warning', () => {
  const { store, history, sync } = alone(sticky('s1'));
  history.apply([{ op: 'create', el: sticky('s2', { x: 300 }) }]);
  sync();
  history.apply([{ op: 'set', id: 's1', fields: { x: 40, y: 50 } }]);
  sync();
  history.apply([{ op: 'set', id: 's2', fields: { text: text('Hello') } }]);
  sync();
  for (let i = 0; i < 3; i++) { assert.equal(history.undo().skipped, false); sync(); }
  assert.equal(store.get('s1').x, 0);
  assert.ok(!store.has('s2'));
});

test('#219: every field the host sets is left out of what undo compares', () => {
  const model = readFileSync(new URL('../../backend/core/model.py', import.meta.url), 'utf8');
  const names = [...model.match(/^SERVER_SET = \(([^)]*)\)/m)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.ok(names.includes('author_pana'));
  const el = Object.fromEntries([...names, 'version', 'updated_by', 'via', 'deleted'].map((k) => [k, 'x']));
  assert.deepEqual(clientFields({ id: 's', ...el }), { id: 's' });
});

// ---- #218: paste and duplicate are one step that undo takes away whole ----

const fresh = () => { let n = 0; return () => `p-${++n}`; };

test('#218: paste of three stickies and an arrow, echoed, is one undo step that removes them all', () => {
  const els = [sticky('a', { z: 'a0' }), sticky('b', { x: 300, z: 'a1' }), sticky('c', { x: 600, z: 'a2' }),
    arrow('ar', { from_id: 'a', to_id: 'b', from_anchor: 'right', to_anchor: 'left', z: 'a3' })];
  const { store, history, sync } = alone(...els);
  const items = copyItems(els.map((el) => store.get(el.id)), () => null);
  const { changes, ids } = pasteChanges(items, { top: store.zRange().top, dx: 24, dy: 24, newId: fresh() });
  history.apply(changes);
  sync();
  assert.equal(ids.length, 4);
  assert.ok(ids.every((id) => store.has(id)));
  assert.equal(store.get(ids[3]).from_id, ids[0]);
  assert.equal(history.size, 1);
  assert.equal(history.undo().skipped, false);
  sync();
  assert.ok(ids.every((id) => !store.has(id)));
  assert.ok(els.every((el) => store.has(el.id)), 'the originals stay');
  assert.equal(history.redo().skipped, false);
  sync();
  assert.ok(ids.every((id) => store.has(id)));
});

test('#218: duplicate of a section with its contents, echoed, undoes in one step', () => {
  const els = [section('f', { z: 'a0' }), sticky('s', { x: 40, y: 40, z: 'a1' })];
  const { store, history, sync } = alone(...els);
  const items = copyItems(els.map((el) => store.get(el.id)), () => null);
  const { changes, ids } = pasteChanges(items, { top: store.zRange().top, dx: 24, dy: 24, newId: fresh() });
  history.apply(changes);
  sync();
  assert.equal(history.undo().skipped, false);
  sync();
  assert.ok(ids.every((id) => !store.has(id)));
  assert.equal(store.size, 2);
});

// ---- #218: every section change is one step, and undoes ----

test('#218: a new section and the name typed right away are one step', () => {
  const { store, history, sync } = alone(sticky('s', { x: 40, y: 40 }));
  const group = 'section:f';
  history.apply([{ op: 'create', el: section('f', { name: '' }) }], { group });
  sync();
  history.apply([{ op: 'set', id: 'f', fields: { name: 'Ideas' } }], { group });
  sync();
  assert.equal(history.size, 1);
  assert.equal(history.undo().skipped, false);
  sync();
  assert.ok(!store.has('f'));
  assert.ok(store.has('s'), 'what was in it stays');
});

test('#218: rename, resize and move with contents of a section, each echoed, undo one by one', () => {
  const { store, history, sync } = alone(section('f'), sticky('s', { x: 40, y: 40 }));
  history.apply([{ op: 'set', id: 'f', fields: { name: 'Risks' } }]);
  sync();
  history.apply([{ op: 'set', id: 'f', fields: { x: -20, y: -20, w: 800, h: 500 } }]);
  sync();
  // A drag of the section moves what is in it, in the same call (tools/select.js).
  history.apply([{ op: 'set', id: 'f', fields: { x: 180, y: 80 } }, { op: 'set', id: 's', fields: { x: 240, y: 140 } }]);
  sync();
  assert.equal(history.undo().skipped, false);
  sync();
  assert.deepEqual([store.get('f').x, store.get('s').x], [-20, 40]);
  assert.equal(history.undo().skipped, false);
  sync();
  assert.deepEqual([store.get('f').x, store.get('f').w], [0, 600]);
  assert.equal(history.undo().skipped, false);
  sync();
  assert.equal(store.get('f').name, 'Ideas');
});

test('#218: undo of a section delete brings the frame back; its contents never left', () => {
  const { store, history, sync } = alone(section('f', { name: 'Ideas' }), sticky('s', { x: 40, y: 40 }));
  history.apply([{ op: 'delete', id: 'f' }]);
  sync();
  assert.ok(!store.has('f'));
  assert.ok(store.has('s'));
  assert.equal(history.undo().skipped, false);
  sync();
  assert.equal(store.get('f').name, 'Ideas');
  assert.equal(store.get('f').author, 'u-me', 'the host keeps who made it');
  assert.ok(store.has('s'));
});

// ---- #99: two people; only a real change by someone else is skipped ----

test('#99: someone else moving another element does not stop my undo', () => {
  const { store, history, sync } = alone(sticky('mine'), sticky('theirs', { x: 300 }));
  history.apply([{ op: 'create', el: sticky('new', { x: 600 }) }]);
  sync();
  // Another person's change comes in a reply.
  store.merge([{ ...store.server('theirs'), x: 900, version: 99, updated_by: 'u-ana' }]);
  assert.equal(history.undo().skipped, false);
  assert.ok(!store.has('new'));
});

test('#99: someone else editing my new sticky keeps it, and says so', () => {
  const { store, history, sync } = alone();
  history.apply([{ op: 'create', el: sticky('new') }]);
  sync();
  store.merge([{ ...store.server('new'), text: text('Marta was here'), version: 99, updated_by: 'u-marta' }]);
  assert.equal(history.undo().skipped, true);
  assert.ok(store.has('new'));
});

// ---- the hint after undo (#218) and who changed what was left (#219) ----

test('the hint says what undo and redo did', () => {
  const t = makeT('en');
  const { store, history, sync } = alone(sticky('a'), sticky('b', { x: 300 }), section('f', { z: 'Zz' }));
  const items = copyItems([store.get('a'), store.get('b')], () => null);
  history.apply(pasteChanges(items, { top: store.zRange().top, dx: 24, newId: fresh() }).changes, { label: 'paste' });
  sync();
  const done = history.undo();
  assert.equal(didText(t, done.did), 'Undo: paste, 2 elements');
  assert.equal(didText(t, history.redo().did, true), 'Redo: paste, 2 elements');
  history.apply([{ op: 'create', el: section('g', { z: 'b0' }) }], { group: 'section:g' });
  history.apply([{ op: 'set', id: 'g', fields: { name: 'Risks' } }], { group: 'section:g' });
  assert.equal(didText(t, history.undo().did), 'Undo: new section');
  const cases = [
    [[{ op: 'set', id: 'f', fields: { name: 'Later' } }], 'Undo: rename'],
    [[{ op: 'set', id: 'f', fields: { w: 900 } }], 'Undo: resize'],
    [[{ op: 'set', id: 'f', fields: { x: 50 } }, { op: 'set', id: 'a', fields: { x: 50 } }], 'Undo: move'],
    [[{ op: 'set', id: 'a', fields: { text: text('Hi') } }], 'Undo: text'],
    [[{ op: 'set', id: 'a', fields: { locked: true } }], 'Undo: lock'],
    [[{ op: 'set', id: 'a', fields: { color: 'pink' } }], 'Undo: change'],
    [[{ op: 'delete', id: 'a' }], 'Undo: delete'],
    [[{ op: 'delete', id: 'a' }, { op: 'delete', id: 'b' }], 'Undo: delete, 2 elements'],
    [[{ op: 'create', el: sticky('n') }], 'Undo: new sticky'],
  ];
  for (const [changes, want] of cases) {
    history.apply(changes);
    sync();
    assert.equal(didText(t, history.undo().did), want);
    sync();
  }
  history.apply([{ op: 'create', el: sticky('d') }], { label: 'duplicate' });
  assert.equal(didText(t, history.undo().did), 'Undo: duplicate');
});

test('undo names the elements it left, and only those', () => {
  const { store, history, sync } = alone(sticky('a'), sticky('b', { x: 300 }));
  history.apply([{ op: 'set', id: 'a', fields: { x: 10 } }, { op: 'set', id: 'b', fields: { x: 310 } }]);
  sync();
  store.merge([{ ...store.server('b'), x: 999, version: 99, updated_by: 'u-marta' }]);
  const done = history.undo();
  assert.equal(done.skipped, true);
  assert.deepEqual(done.skippedIds, ['b']);
  assert.equal(store.get('a').x, 0, 'the rest is undone');
  assert.equal(store.get('b').x, 999);
});

test('the conflict and hint strings are there in every language', async () => {
  const keys = ['undo.did', 'undo.redid', 'undo.changedBy', 'undo.changedMany', 'undo.show',
    ...['sticky', 'rect', 'ellipse', 'diamond', 'text', 'arrow', 'section', 'table'].map((x) => `undo.what.new.${x}`),
    ...['paste', 'pasteOne', 'duplicate', 'duplicateOne', 'new', 'delete', 'deleteOne', 'move', 'resize', 'rename',
      'text', 'lock', 'unlock', 'edit'].map((x) => `undo.what.${x}`)];
  for (const lang of ['en', 'es', 'pt']) {
    const strings = (await import(`../../gui/strings/${lang}.js`)).default;
    for (const k of keys) assert.ok(strings[k], `${lang} ${k}`);
  }
  assert.equal(makeT('en')('undo.changedBy', { name: 'Marta', what: 'Onboarding' }),
    'Marta changed “Onboarding” after you, so it was not undone.');
});

test('a table row added is a change, not text, in the hint', async () => {
  const { describe } = await import('../../gui/history.js');
  const before = { id: 't', type: 'table', row_ids: ['r1'], col_ids: ['c1'], cells: {} };
  const after = { ...before, row_ids: ['r1', 'r2'] };
  const step = { entries: [{ id: 't', before, after, ops: [{ action: 'add_row', target: 'r2', after: 'r1' }] }] };
  assert.equal(describe(step).what, 'edit');
  const typed = { entries: [{ id: 't', before, after: { ...before, cells: { 'r1:c1': 'hi' } }, ops: [] }] };
  assert.equal(describe(typed).what, 'text');
});
