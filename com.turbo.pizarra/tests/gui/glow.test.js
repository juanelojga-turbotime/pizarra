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

import { glowAlpha } from '../../gui/ui/glow.js';
import { withAlpha } from '../../gui/canvas/overlay.js';

test('a deletion leaves a ghost with its last geometry and its editor', () => {
  const g = new Map();
  const el = { id: 'a', type: 'sticky', x: 1, y: 2, w: 3, h: 4 };
  applyGlow(g, [{ id: 'a', deleted: true, who: pana }], who, 10, () => el);
  assert.deepEqual(g.get('a').ghost, el);
  assert.equal(g.get('a').person, pana);
});

test('a deletion with nothing to show adds no entry', () => {
  const g = new Map();
  applyGlow(g, [{ id: 'a', deleted: true, who: pana }], who, 10, () => null);
  assert.equal(g.size, 0);
});

test('deleting one card after another keeps the earlier ghost fading', () => {
  const g = new Map();
  applyGlow(g, [{ id: 'a', deleted: true, who: pana }], who, 1, (c) => ({ id: c.id }));
  applyGlow(g, [{ id: 'b', deleted: true, who: pana }], who, 2, (c) => ({ id: c.id }));
  assert.deepEqual([...g.keys()].sort(), ['a', 'b']);
});

test('a ghost fades out over its life; reduced motion shows it whole then drops it', () => {
  const o = { glowMs: 5000, ghostMs: 1500 };
  const gh = { start: 0, ghost: {} };
  assert.equal(glowAlpha(gh, 0, o), 1);
  assert.ok(glowAlpha(gh, 1200, o) < 0.5);
  assert.equal(glowAlpha(gh, 1500, o), 0);
  assert.equal(glowAlpha(gh, 1200, { ...o, reduced: true }), 1);
  assert.equal(glowAlpha({ start: 0 }, 3000, o), 1);
  assert.ok(glowAlpha({ start: 0 }, 4500, o) < 1);
});

test('shadow colours are tinted with alpha', () => {
  assert.equal(withAlpha('#ff0000', 0.3), 'rgba(255,0,0,0.3)');
  assert.equal(withAlpha('#0f0', 0.5), 'rgba(0,255,0,0.5)');
  assert.equal(withAlpha('rgb(1, 2, 3)', 0.2), 'rgba(1,2,3,0.2)');
});

import { planReveal, REVEAL_STEP_MS } from '../../gui/ui/glow.js';

test("a Pana's several new cards are revealed one by one", () => {
  const ch = [{ id: 'a', via: 'pana' }, { id: 'b', via: 'pana' }, { id: 'c', via: 'pana' }];
  const plan = planReveal(ch, () => true, 100);
  assert.deepEqual(plan.map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(plan.map((p) => p.at), [100, 100 + REVEAL_STEP_MS, 100 + 2 * REVEAL_STEP_MS]);
  assert.ok(REVEAL_STEP_MS >= 250 && REVEAL_STEP_MS <= 400);
});

test('no stagger for deletions, edits, one card, humans or reduced motion', () => {
  const del = [{ id: 'a', via: 'pana', deleted: true }, { id: 'b', via: 'pana', deleted: true }];
  assert.deepEqual(planReveal(del, () => true, 0), []);
  const edits = [{ id: 'a', via: 'pana' }, { id: 'b', via: 'pana' }];
  assert.deepEqual(planReveal(edits, () => false, 0), []);
  assert.deepEqual(planReveal([{ id: 'a', via: 'pana' }], () => true, 0), []);
  const human = [{ id: 'a', via: '' }, { id: 'b', via: '' }];
  assert.deepEqual(planReveal(human, () => true, 0), []);
  assert.deepEqual(planReveal(edits, () => true, 0, { reduced: true }), []);
});

test('a glow waiting for its reveal is invisible until then', () => {
  const opts = { glowMs: 3000, ghostMs: 1500 };
  assert.equal(glowAlpha({ start: 500 }, 100, opts), 0);
  assert.equal(glowAlpha({ start: 500 }, 600, opts), 1);
});
