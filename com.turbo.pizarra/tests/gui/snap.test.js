// Alignment guides and snapping (pizarra/alignment-guides-spec.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapMove, snapResize, snapCandidates, unionBox, resizeGuides, oneGuidePerAxis, dragOffset } from '../../gui/canvas/snap.js';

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

test('a resize pushed off its line shows no guide, not the other edge', () => {
  // The bottom edge aimed at 200 (key y:l:end:400), but the text kept the box
  // taller (to 210); its top edge still lines up with C's top at 0.
  const C = { x: 300, y: 0, w: 100, h: 200 };
  const g = resizeGuides({ x: 0, y: 0, w: 100, h: 210 }, [C], { x: null, y: 'y:l:end:400' });
  assert.equal(g.length, 0);
  const on = resizeGuides({ x: 0, y: 0, w: 100, h: 200 }, [C], { x: null, y: 'y:l:end:400' });
  assert.deepEqual(on.map((x) => [x.kind, x.axis, x.at]), [['line', 'y', 200]]);
});

test('a size snap shows its size guide even when another edge lines up', () => {
  // Right edge dragged to make it 100 wide like B; its left edge lines up with D.
  const D = { x: 0, y: 400, w: 50, h: 50 };
  const g = resizeGuides({ x: 0, y: 200, w: 100, h: 50 }, [B, D], { x: 'x:s:100', y: null });
  assert.deepEqual(g.map((x) => [x.kind, x.axis, x.size]), [['size', 'x', 100]]);
});

test('no fallback guide when the winning kind has none', () => {
  const line = { kind: 'line', axis: 'x', at: 0, from: 0, to: 10, marks: [] };
  assert.deepEqual(oneGuidePerAxis([line], { x: 'x:g:mid' }), []);
  assert.deepEqual(oneGuidePerAxis([line], { x: 'x:l:0:40' }), []);
  assert.deepEqual(oneGuidePerAxis([line], { x: 'x:l:0:0' }), [line]);
});

test('a snapped move lands on a whole unit, as a drop does', () => {
  const W = { x: 0, y: 0, w: 101, h: 100 }; // centre 50.5
  const r = snapMove({ x: 28, y: 300, w: 40, h: 40 }, [W], 6);
  assert.equal(28 + r.dx, Math.round(28 + r.dx));
  // Centres can only be half a unit apart: no snap at all, rather than a jump with no guide.
  assert.deepEqual([r.dx, r.guides.length, r.keep.x], [0, 0, null]);
  const t = snapMove({ x: 113.2, y: 300, w: 87.4, h: 20 }, [{ x: 200, y: 300, w: 50, h: 50 }], 6);
  assert.ok(t.dx === 0 || t.guides.some((g) => g.axis === 'x'));
});

test('an Alt-drag copy snapped back on its originals follows the pointer, as shown', () => {
  // The copy starts on the original A; the pointer has moved 4 right.
  const s = snapMove({ x: 4, y: 0, w: 100, h: 100 }, [A], 6);
  assert.equal(s.dx, -4);
  assert.deepEqual(dragOffset([4, 0], s, true), { dx: 4, dy: 0, guides: [], keep: null });
  // A plain move keeps the snap, and a copy that the snap moves elsewhere does too.
  assert.deepEqual([dragOffset([4, 0], s, false).dx, dragOffset([4, 0], s, false).guides.length > 0], [0, true]);
  const far = snapMove({ x: 4, y: 150, w: 100, h: 100 }, [A], 6);
  assert.equal(dragOffset([4, 150], far, true).dx, 0);
  // Dragged back to the start: no offset, so no copy is made.
  assert.deepEqual([dragOffset([0, 0], snapMove(A, [A], 6), true).dx, dragOffset([0, 0], snapMove(A, [A], 6), true).dy], [0, 0]);
});
