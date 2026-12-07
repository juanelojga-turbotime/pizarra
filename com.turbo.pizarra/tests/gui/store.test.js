import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeStore } from '../../gui/store.js';
import { sizeOf } from '../../gui/sync.js';

const el = (id, extra = {}) => ({ id, type: 'sticky', x: 0, y: 0, w: 200, h: 200, z: 'a0', locked: false,
  color: 'yellow', wide: false, text: { s: '', marks: [] }, show_author: true, ...extra });
const srv = (id, version, extra = {}) => ({ ...el(id, extra), version, deleted: false });

test('a change is drawn at once and folded while unsent', () => {
  const s = makeStore();
  const heard = [];
  s.onChange((ids) => heard.push([...ids]));
  s.apply([{ op: 'create', el: el('a') }]);
  s.apply([{ op: 'set', id: 'a', fields: { x: 5 } }]);
  s.apply([{ op: 'set', id: 'a', fields: { y: 6 } }]);
  assert.equal(s.get('a').x, 5);
  assert.equal(s.get('a').y, 6);
  const batch = s.takeBatch(10, 1e6, sizeOf);
  assert.equal(batch.length, 1, 'the sets were folded into the create');
  assert.deepEqual([batch[0].el.x, batch[0].el.y], [5, 6]);
  assert.deepEqual(heard, [['a'], ['a'], ['a']]);
});

test('create then delete before sending cancels both', () => {
  const s = makeStore();
  s.apply([{ op: 'create', el: el('a') }, { op: 'delete', id: 'a' }]);
  assert.equal(s.has('a'), false);
  assert.equal(s.hasPending(), false);
});

test('the server copy wins only with a higher version, and pending stays on top', () => {
  const s = makeStore();
  s.merge([srv('a', 3, { x: 1 })]);
  s.merge([srv('a', 2, { x: 9 })]);
  assert.equal(s.get('a').x, 1);
  s.apply([{ op: 'set', id: 'a', fields: { color: 'pink' } }]);
  s.merge([srv('a', 4, { x: 7 })]);
  assert.deepEqual([s.get('a').x, s.get('a').color], [7, 'pink']);
  s.merge([{ ...srv('a', 5), deleted: true }]);
  assert.equal(s.has('a'), false, 'a set on top of a tombstone keeps nothing alive');
});

test('a tombstone from the host removes the element', () => {
  const s = makeStore();
  s.merge([srv('a', 1)]);
  s.merge([{ ...srv('a', 2), deleted: true }]);
  assert.equal(s.has('a'), false);
});

test('confirm, refuse, retry and drop', () => {
  const s = makeStore();
  s.merge([srv('a', 1, { x: 1 }), srv('b', 1, { x: 1 })]);
  s.apply([{ op: 'set', id: 'a', fields: { x: 2 } }, { op: 'set', id: 'b', fields: { x: 2 } }]);
  s.takeBatch(10, 1e6, sizeOf);
  s.apply([{ op: 'set', id: 'a', fields: { y: 3 } }]);
  s.retry();
  assert.equal(s.takeBatch(10, 1e6, sizeOf).length, 3, 'a retried call goes first, unchanged');
  s.merge([srv('b', 2, { x: 2 })]);
  s.confirm([{ id: 'a', code: 'held' }]);
  assert.deepEqual([s.get('a').x, s.get('a').y, s.get('b').x], [1, 0, 2]);
  assert.equal(s.busy(), false);
  s.apply([{ op: 'set', id: 'b', fields: { x: 8 } }]);
  s.takeBatch(10, 1e6, sizeOf);
  s.drop();
  assert.equal(s.get('b').x, 2);
});

test('batches split by count and bytes, in order', () => {
  const s = makeStore();
  for (let i = 0; i < 5; i++) s.apply([{ op: 'create', el: el(`e${i}`, { text: { s: 'x'.repeat(400), marks: [] } }) }]);
  const first = s.takeBatch(2, 1e6, sizeOf);
  assert.deepEqual(first.map((c) => c.el.id), ['e0', 'e1']);
  s.confirm();
  // Room for exactly two: each change, its comma, and the brackets.
  const one = sizeOf({ op: 'create', el: s.get('e2') });
  const second = s.takeBatch(10, 2 + 2 * (one + 1), sizeOf);
  assert.deepEqual(second.map((c) => c.el.id), ['e2', 'e3']);
});

test('the z range of live elements', () => {
  const s = makeStore();
  s.merge([srv('a', 1, { z: 'a3' }), srv('b', 1, { z: 'a1' })]);
  assert.deepEqual(s.zRange(), { top: 'a3', bottom: 'a1' });
});
