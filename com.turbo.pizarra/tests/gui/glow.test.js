import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGlow } from '../../gui/ui/glow.js';

const pana = { caller: 'admin', via: 'pana', name: 'Juan', pana_name: 'Spock' };
const ana = { caller: 'ana', via: '', name: 'Ana' };
const who = (c) => c.who;

test('one editor glows on one element: the next one clears the last', () => {
  const g = new Map();
  applyGlow(g, [{ id: 'a', who: pana }], who, 1);
  applyGlow(g, [{ id: 'b', who: pana }], who, 2);
  assert.deepEqual([...g.keys()], ['b']);
});

test('a batch from one editor glows together; other editors keep theirs', () => {
  const g = new Map();
  applyGlow(g, [{ id: 'x', who: ana }], who, 1);
  applyGlow(g, [{ id: 'a', who: pana }, { id: 'b', who: pana }], who, 2);
  assert.deepEqual([...g.keys()].sort(), ['a', 'b', 'x']);
  applyGlow(g, [{ id: 'c', who: pana }], who, 3);
  assert.deepEqual([...g.keys()].sort(), ['c', 'x']);
});

test('a person and their Pana are two editors', () => {
  const g = new Map();
  const juan = { caller: 'admin', via: '', name: 'Juan' };
  applyGlow(g, [{ id: 'a', who: pana }, { id: 'b', who: juan }], who, 1);
  assert.equal(g.size, 2);
});
