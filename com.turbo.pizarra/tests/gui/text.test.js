import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakLines, makeLayoutCache } from '../../gui/text/layout.js';
import { plain, textOf } from '../../gui/text/model.js';
import { stickyHeight } from '../../gui/canvas/draw/sticky.js';
import { MAX_TEXT, STICKY_MIN_H } from '../../gui/limits.js';

const mono = (s) => s.length * 10; // every character 10 wide

test('lines break at spaces', () => {
  assert.deepEqual(breakLines('one two three', 70, mono), ['one two', 'three']);
});

test('new lines are kept, empty lines too', () => {
  assert.deepEqual(breakLines('a\n\nb', 100, mono), ['a', '', 'b']);
});

test('a word longer than the line breaks anywhere', () => {
  assert.deepEqual(breakLines('abcdefghij', 40, mono), ['abcd', 'efgh', 'ij']);
  assert.deepEqual(breakLines('hi abcdefgh', 40, mono), ['hi', 'abcd', 'efgh']);
});

test('spaces hang at the end of a line', () => {
  assert.deepEqual(breakLines('abc   def', 40, mono), ['abc', 'def']);
});

test('the cache answers the same lines until the text or width changes', () => {
  let calls = 0;
  const cache = makeLayoutCache(() => (s) => { calls += 1; return mono(s); });
  const a = cache.lines('x', 'one two', 70, 'f');
  const before = calls;
  assert.equal(cache.lines('x', 'one two', 70, 'f'), a);
  assert.equal(calls, before);
  assert.deepEqual(cache.lines('x', 'one two', 30, 'f'), ['one', 'two']);
});

test('text objects and sticky height', () => {
  assert.equal(plain('x'.repeat(MAX_TEXT + 5)).s.length, MAX_TEXT);
  assert.equal(textOf(null), '');
  assert.equal(stickyHeight(1, true), STICKY_MIN_H);
  assert.ok(stickyHeight(20, true) > STICKY_MIN_H);
});
