// The open arrowhead (spec #178, part C): two lines at the `to` end, the same
// on the board's canvas and in PNG export (the Quick-add preview draws through
// the same drawElement as the canvas). Nothing is filled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawElement } from '../../gui/canvas/scene.js';
import { renderPng } from '../../gui/png.js';
import { ARROW_HEAD } from '../../gui/limits.js';

const TOKENS = { textSecondary: '#555', surface: '#fff', text: '#000', body: '#eee', font: 'sans-serif' };
const arrow = {
  id: 'a', type: 'arrow', z: 1, from_id: null, to_id: null, from_anchor: null, to_anchor: null,
  from_point: [0, 0], to_point: [100, 0], style: 'straight', label: { s: '', marks: [] },
};
const geo = { points: [[0, 0], [100, 0]], label: null, box: { x: 0, y: 0, w: 100, h: 0 } };

// A 2D context that records every path and what was done with it.
function recorder() {
  const paths = [];
  let cur = null;
  const ctx = {
    fills: 0,
    beginPath() { cur = []; },
    moveTo(x, y) { cur.push(['M', x, y]); },
    lineTo(x, y) { cur.push(['L', x, y]); },
    closePath() { cur.push(['Z']); },
    stroke() { paths.push({ how: 'stroke', ops: cur.slice(), width: ctx.lineWidth, ink: ctx.strokeStyle }); },
    fill() { ctx.fills++; paths.push({ how: 'fill', ops: cur.slice() }); },
    fillRect() {}, setTransform() {}, rect() {}, roundRect() {}, save() {}, restore() {},
  };
  return { ctx, paths };
}

const round = (v) => (Array.isArray(v) ? v.map(round) : typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);

function canvasHead() {
  const { ctx, paths } = recorder();
  drawElement(ctx, arrow, 1, TOKENS, null, { geo });
  return { ctx, paths };
}

test('the arrowhead is open: two lines meeting at the tip, nothing filled', () => {
  const { ctx, paths } = canvasHead();
  assert.equal(ctx.fills, 0, 'no filled triangle');
  assert.equal(paths.length, 2, 'the line, then the head');
  const [line, head] = paths;
  // The line runs all the way to the tip.
  assert.deepEqual(round(line.ops), [['M', 0, 0], ['L', 100, 0]]);
  // The head: left end, the tip, right end: two segments, not closed.
  assert.equal(head.how, 'stroke');
  assert.equal(head.ops.length, 3);
  assert.ok(!head.ops.some((o) => o[0] === 'Z'), 'the head is not closed');
  const [[, lx, ly], [, tx, ty], [, rx, ry]] = head.ops;
  assert.deepEqual([tx, ty], [100, 0], 'both lines meet at the to end');
  assert.deepEqual([Math.round(lx), Math.round(rx)], [100 - ARROW_HEAD, 100 - ARROW_HEAD]);
  assert.deepEqual([Math.round(ly), Math.round(ry)].sort((a, b) => a - b), [-6, 6]);
  // The head's lines have the arrow's own stroke and ink.
  assert.equal(head.width, line.width);
  assert.equal(head.ink, line.ink);
});

test('PNG export draws the same open head as the canvas', () => {
  const canvas = canvasHead().paths;
  const rec = recorder();
  const prev = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => rec.ctx }) };
  try {
    const out = renderPng([arrow], {
      tokens: TOKENS, layout: null, arrowGeo: () => geo, drawnBox: () => null, scale: 1,
    });
    assert.ok(out, 'a picture');
  } finally {
    globalThis.document = prev;
  }
  assert.equal(rec.ctx.fills, 0, 'nothing filled but the background (fillRect)');
  assert.deepEqual(round(rec.paths.map((p) => p.ops)), round(canvas.map((p) => p.ops)));
});
