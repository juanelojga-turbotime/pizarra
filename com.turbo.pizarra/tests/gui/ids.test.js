// Ids and z keys: the same keys as backend/core/zkey.py, from the shared vectors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newId, zBetween, zAbove, zBelow, validZ } from '../../gui/ids.js';

const vectors = JSON.parse(readFileSync(new URL('./zkey_vectors.json', import.meta.url), 'utf8'));

test('z keys match the back end', () => {
  assert.ok(vectors.length > 500);
  for (const [a, b, want] of vectors) assert.equal(zBetween(a, b), want, `${a} .. ${b}`);
});

test('z keys sort and stay short above the top', () => {
  const keys = [zAbove(null)];
  for (let i = 0; i < 3000; i++) keys.push(zAbove(keys.at(-1)));
  assert.deepEqual([...keys].sort(), keys);
  assert.ok(Math.max(...keys.map((k) => k.length)) <= 5);
  assert.ok(zBelow('a0') < 'a0');
  assert.ok(validZ('a0') && !validZ('a00') && !validZ('b1') && !validZ(''));
});

test('ids are 20 characters of the allowed set', () => {
  const id = newId();
  assert.match(id, /^[A-Za-z0-9_-]{20}$/);
  assert.notEqual(newId(), id);
});
