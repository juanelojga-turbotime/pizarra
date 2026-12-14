// Alignment guides and snapping (pizarra/alignment-guides-spec.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapMove, snapResize, snapCandidates, unionBox } from '../../gui/canvas/snap.js';

const A = { x: 0, y: 0, w: 100, h: 100 };
const B = { x: 300, y: 0, w: 100, h: 100 };

test('an edge within tolerance snaps, with a guide', () => {
  const r = snapMove({ x: 0, y: 204, w: 100, h: 50 }, [A], 6);
  assert.equal(r.dx, 0);
  const far = snapMove({ x: 4, y: 300, w: 100, h: 50 }, [A], 6);
  assert.equal(far.dx, -4);
  assert.ok(far.guides.some((g) => g.kind === 'line' && g.axis === 'x' && g.at === 0));
});

test('nothing snaps beyond tolerance, and no guides show', () => {
  const r = snapMove({ x: 120, y: 300, w: 50, h: 50 }, [A], 6);
  assert.deepEqual([r.dx, r.dy, r.guides.length], [0, 0, 0]);
});

test('centers snap to centers', () => {
  const r = snapMove({ x: 28, y: 300, w: 40, h: 40 }, [A], 6);
  assert.equal(r.dx, 2);
});

test('centered between two neighbours: equal gaps, with a gap guide', () => {
  const r = snapMove({ x: 153, y: 3, w: 100, h: 100 }, [A, B], 6);
  assert.equal(r.dx, -3);
  const g = r.guides.find((x) => x.kind === 'gap');
  assert.equal(g.size, 50);
  assert.equal(g.segs.length, 2);
});

test('the same gap as an existing pair in the row', () => {
  const C = { x: 150, y: 0, w: 100, h: 100 }; // gap 50 between A and C
  const r = snapMove({ x: 302, y: 0, w: 100, h: 100 }, [A, C], 6);
  // C ends at 250; a gap of 50 puts it at 300.
  assert.equal(r.dx, -2);
});

test('a held snap sticks a little longer, then lets go', () => {
  const first = snapMove({ x: 5, y: 300, w: 50, h: 50 }, [A], 6, null, 2);
  assert.equal(first.dx, -5);
  const held = snapMove({ x: 7, y: 300, w: 50, h: 50 }, [A], 6, first.keep, 2);
  assert.equal(held.dx, -7);
  const gone = snapMove({ x: 9, y: 300, w: 50, h: 50 }, [A], 6, held.keep, 2);
  assert.equal(gone.dx, 0);
});

test('resize snaps only the dragged edge, and to a matching size', () => {
  const r = snapResize({ x: 0, y: 200, w: 304, h: 50 }, [B], 6, { x: 'end', y: null });
  assert.equal(r.dx, -4);
  assert.equal(r.dy, 0);
  const s = snapResize({ x: 600, y: 200, w: 97, h: 50 }, [B], 6, { x: 'end', y: null });
  assert.equal(s.dx, 3);
});

test('candidates keep the nearest', () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ x: i * 1000, y: 0, w: 10, h: 10 }));
  assert.deepEqual(snapCandidates(many, { x: 0, y: 0, w: 1, h: 1 }, 2).map((b) => b.x), [0, 1000]);
  assert.deepEqual(unionBox([A, B]), { x: 0, y: 0, w: 400, h: 100 });
});

test('only one guide per axis, the winning one', () => {
  // Same size as A, near it: left, center and right all match, but one guide shows.
  const r = snapMove({ x: 3, y: 300, w: 100, h: 100 }, [A], 6);
  assert.equal(r.dx, -3);
  assert.equal(r.guides.filter((g) => g.axis === 'x').length, 1);
});
