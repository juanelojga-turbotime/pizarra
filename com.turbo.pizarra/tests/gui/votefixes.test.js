// 9 Dec 2026 fixes: one name pill per person on a multi-select and the voting
// UX (X on my dots, winners in green).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupByPerson } from '../../gui/ui/glow.js';
import { winnerIds, dotCross, dotPoints } from '../../gui/canvas/draw/vote.js';
import en from '../../gui/strings/en.js';
import es from '../../gui/strings/es.js';

const src = (p) => readFileSync(new URL(`../../gui/${p}`, import.meta.url), 'utf8');

test('several elements of one holder get one name, above the box round them all', () => {
  const ana = { caller: 'a', via: '' };
  const anaPana = { caller: 'a', via: 'pana' };
  const groups = groupByPerson([
    { person: ana, box: { x: 10, y: 50, w: 20, h: 20 } },
    { person: ana, box: { x: 100, y: 20, w: 30, h: 10 }, alpha: 0.5 },
    { person: anaPana, box: { x: 0, y: 0, w: 5, h: 5 } },
  ]);
  assert.equal(groups.length, 2, 'a person and their Pana are two editors');
  assert.deepEqual(groups[0].box, { x: 10, y: 20, w: 120, h: 50 });
  assert.deepEqual(groups[0].anchor, { x: 100, y: 20, w: 30, h: 10 }, 'the name sits on the topmost element');
  const far = groupByPerson([
    { person: ana, box: { x: 0, y: 0, w: 10, h: 10 } },
    { person: ana, box: { x: 3000, y: 2000, w: 10, h: 10 } },
  ], (b) => b.x > 1000);
  assert.deepEqual(far[0].anchor, { x: 3000, y: 2000, w: 10, h: 10 }, 'an element on screen wins');
  assert.equal(groups[0].alpha, 1);
  assert.equal(groupByPerson([]).length, 0);
});

test('the overlay draws names from the groups, not per element', () => {
  const o = src('canvas/overlay.js');
  assert.match(o, /groupByPerson\(heldTags\b/);
  assert.match(o, /groupByPerson\(glowTags\b/);
});

test('the winners are the highest total, ties included', () => {
  assert.deepEqual([...winnerIds({ a: 3, b: 5, c: 5, d: 1 })].sort(), ['b', 'c']);
  assert.equal(winnerIds({}).size, 0);
  assert.equal(winnerIds({ a: 0 }).size, 0);
});

test('my dot carries a small x inside it', () => {
  const [p] = dotPoints({ x: 0, y: 0, w: 100, h: 100 }, 1);
  const lines = dotCross(p, 7);
  assert.equal(lines.length, 2);
  for (const [x1, y1, x2, y2] of lines) for (const [x, y] of [[x1, y1], [x2, y2]]) assert.ok(Math.hypot(x - p.x, y - p.y) < 7);
});

test('the new strings exist in English and Spanish', () => {
  for (const k of ['vote.winners']) {
    assert.ok(en[k], k);
    assert.ok(es[k] && es[k] !== en[k], k);
  }
});

test('drawOverlay writes one name for a person holding three elements', async () => {
  const { drawOverlay } = await import('../../gui/canvas/overlay.js');
  const texts = [];
  const ctx = new Proxy({}, {
    get(target, k) {
      if (k in target) return target[k];
      if (k === 'fillText') return (s) => texts.push(s);
      if (k === 'measureText') return () => ({ width: 30 });
      if (k === 'getTransform') return () => ({ scale() { return this; }, translate() { return this; } });
      return () => {};
    },
    set(target, k, v) { target[k] = v; return true; },
  });
  const els = ['a', 'b', 'c'].map((id, i) => ({ id, type: 'rect', x: i * 300, y: 0, w: 200, h: 100 }));
  const store = { get: (id) => els.find((e) => e.id === id) };
  const spock = { caller: 'admin', via: 'pana', color: 'magenta', pana_name: 'Spock' };
  const held = new Map(els.map((e) => [e.id, spock]));
  const tokens = { font: 'sans', surface: '#fff', text: '#000', accent: '#00f', onTints: {}, tints: {} };
  drawOverlay(ctx, { x: 0, y: 0, zoom: 1 }, 1000, 600, tokens, {
    store, selection: new Set(), held, glow: new Map(), now: 0, layout: { layout: () => ({ lines: [], h: 0, w: 0 }) },
    nameTag: (p) => p.pana_name, authorLabel: () => '', drag: null, resize: null,
  });
  assert.equal(texts.filter((s) => s === 'Spock').length, 1);
});


test('a winner is drawn green and solid, never dashed', () => {
  const v = src('canvas/draw/vote.js');
  assert.doesNotMatch(v, /setLineDash/);
  assert.match(v, /v\.winners && v\.winners\.has\(id\)/);
});
