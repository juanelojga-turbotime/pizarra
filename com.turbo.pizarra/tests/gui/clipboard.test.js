// Copy, paste and duplicate (step 8): what a copy keeps, the plain text it
// writes, the creates a paste makes, and a paste of 200 stickies split into
// calls under 100 KB that lands whole.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeClipboard, copyItems, plainText, boundsOf, pasteChanges, pastedText } from '../../gui/clipboard.js';
import { makeStore } from '../../gui/store.js';
import { makeSync } from '../../gui/sync.js';
import { makeHistory } from '../../gui/history.js';
import { MAX_FIELD_BYTES } from '../../gui/limits.js';

const text = (s) => ({ s, marks: [] });
const sticky = (id, extra = {}) => ({ id, type: 'sticky', x: 0, y: 0, w: 200, h: 200, z: 'a0', locked: false,
  color: 'yellow', wide: false, text: text(''), show_author: true, ...extra });
const arrow = (id, extra = {}) => ({ id, type: 'arrow', x: 0, y: 0, w: 1, h: 1, z: 'a5', locked: false,
  from_id: null, to_id: null, from_anchor: null, to_anchor: null, from_point: [0, 0], to_point: [10, 0],
  style: 'straight', label: text(''), ...extra });
const counter = () => { let n = 0; return () => `n${++n}`; };

test('a copy drops the fields the server sets, and frees an arrow end on an element left out', () => {
  const a = arrow('a', { from_id: 's1', from_point: null, to_id: 'gone', to_point: null, to_anchor: 'left' });
  const items = copyItems([{ ...sticky('s1'), version: 3, author_name: 'Ana', updated_by: 'x' }, a],
    (el, end) => (end === 'to' ? [400, 50] : null));
  assert.ok(!('version' in items[0]) && !('author_name' in items[0]));
  const ca = items.find((el) => el.id === 'a');
  assert.equal(ca.from_id, 's1');
  assert.equal(ca.to_id, null);
  assert.deepEqual(ca.to_point, [400, 50]);
  assert.equal(ca.to_anchor, null);
});

test('plain text: top to bottom then left to right, a table as tab-separated rows', () => {
  const items = [
    sticky('b', { x: 300, y: 0, text: text('second') }),
    sticky('a', { x: 0, y: 0, text: text('first') }),
    sticky('c', { x: 0, y: 500, text: text('') }),
    { id: 't', type: 'table', x: 0, y: 800, w: 1, h: 1, z: 'a', row_ids: ['r1', 'r2'], col_ids: ['c1', 'c2'],
      cells: { 'r1:c1': text('Name'), 'r1:c2': text('Role'), 'r2:c1': text('Ana\nB') } },
    { id: 'f', type: 'section', x: 0, y: 300, w: 1, h: 1, z: 'a', name: 'Ideas', color: 'blue' },
  ];
  assert.equal(plainText(items), 'first\nsecond\nIdeas\nName\tRole\nAna B\t');
});

test('a paste gets new ids and z keys above the top, rewires arrows, and moves free ends', () => {
  const items = [
    sticky('s1', { x: 0, y: 0, z: 'a1' }),
    sticky('s2', { x: 300, y: 0, z: 'a0', locked: true }),
    arrow('a', { from_id: 's1', from_point: null, to_point: [900, 900], z: 'a2' }),
  ];
  const { changes, ids } = pasteChanges(items, { top: 'a5', dx: 10, dy: 20, newId: counter() });
  assert.deepEqual(changes.map((c) => c.op), ['create', 'create', 'create']);
  const els = changes.map((c) => c.el);
  assert.deepEqual(els.map((el) => el.type), ['sticky', 'sticky', 'arrow']); // arrows last
  assert.equal(new Set(ids).size, 3);
  assert.ok(ids.every((id) => !['s1', 's2', 'a'].includes(id)));
  assert.ok(els.every((el) => el.z > 'a5'));
  // The old order is kept: s2 (a0) under s1 (a1) under the arrow (a2).
  const z = Object.fromEntries(els.map((el) => [el.x === 310 ? 's2' : el.type === 'arrow' ? 'a' : 's1', el.z]));
  assert.ok(z.s2 < z.s1 && z.s1 < z.a);
  const a = els[2];
  const s1 = els.find((el) => el.type === 'sticky' && el.x === 10);
  assert.equal(a.from_id, s1.id);
  assert.deepEqual(a.to_point, [910, 920]);
  assert.ok(els.every((el) => el.locked === false));
  // The items themselves are untouched, so they paste again.
  assert.equal(items[0].id, 's1');
});

test('bounds, pasted text and the clipboard holder', () => {
  assert.deepEqual(boundsOf([sticky('a', { x: -10, y: 5 }), sticky('b', { x: 100, y: 100, w: 400 })]), { x: -10, y: 5, w: 510, h: 295 });
  assert.equal(boundsOf([]), null);
  assert.deepEqual(pastedText('a\r\nb\tc\u0007'), text('a\nb    c'));
  const clip = makeClipboard();
  assert.ok(clip.empty);
  clip.put([sticky('a')], 'x');
  assert.ok(!clip.empty);
  assert.equal(clip.text(), 'x');
});

test('a paste of 200 stickies is split into calls under 100 KB and lands whole', async () => {
  // 200 stickies with long text: about 400 KB of creates.
  const long = 'Whiteboard '.repeat(240);
  const items = Array.from({ length: 200 }, (_, i) => sticky(`s${i}`, { x: (i % 20) * 220, y: Math.floor(i / 20) * 220, text: text(long) }));
  const store = makeStore();
  const history = makeHistory({ get: (id) => store.get(id), send: (c) => store.apply(c) });
  const { changes, ids } = pasteChanges(items, { top: null, dx: 0, dy: 1000 });
  history.apply(changes);
  assert.equal(history.size, 1); // one undo step

  const landed = new Map();
  const calls = [];
  let v = 0;
  const api = {
    async pull() { return { ok: true, version: v, role: 'editor', changes: [], presence: [], reload: false }; },
    async sync(board, since, field) {
      // The host's cap is on the field as it arrives: the JSON string, escaped again.
      const bytes = Buffer.byteLength(JSON.stringify(field));
      calls.push(bytes);
      assert.ok(bytes < MAX_FIELD_BYTES, `a call of ${bytes} bytes`);
      v += 1;
      const list = JSON.parse(field);
      for (const c of list) landed.set(c.el.id, c.el);
      return { ok: true, version: v, role: 'editor', reload: false, presence: [], refused: [],
        changes: list.map((c) => ({ ...c.el, version: v, deleted: false })) };
    },
  };
  const sync = makeSync({ api, store, boardId: 'b', setTimer: (fn) => setImmediate(fn), clearTimer: clearImmediate });
  sync.start();
  for (let i = 0; i < 100 && store.busy(); i++) await new Promise((r) => setImmediate(r));
  sync.stop();
  assert.ok(calls.length >= 4, `${calls.length} calls`);
  assert.equal(landed.size, 200);
  for (const id of ids) assert.equal(landed.get(id).text.s, long);
  assert.equal(store.size, 200);
  // And one undo takes the whole paste away.
  history.undo();
  assert.equal(store.size, 0);
});
