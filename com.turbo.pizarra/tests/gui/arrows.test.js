// Arrows (step 5): anchors, ends, straight and elbow routes, the label's place,
// hit distance, and the changes the arrow tool and a delete make.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  anchorPoint, facing, nearestAnchor, arrowEnds, routeOf, elbowRoute, simplify, midPoint, distToRoute, routeBox, routeLength,
} from '../../gui/canvas/route.js';
import { headOf } from '../../gui/canvas/draw/arrow.js';
import { endAt, endFields, boxFields, newArrow, movedArrow, freeEnds, attachable } from '../../gui/tools/arrow.js';
import { makeStore } from '../../gui/store.js';
import { SpatialGrid } from '../../gui/canvas/grid.js';
import { hitTest } from '../../gui/tools/select.js';
import { ARROW_GAP } from '../../gui/limits.js';

const A = { x: 0, y: 0, w: 200, h: 100 };
const B = { x: 400, y: 300, w: 100, h: 100 };
const boxes = { a: A, b: B };
const boxOf = (id) => boxes[id] || null;
const arrow = (fields) => ({
  id: 'x', type: 'arrow', from_id: null, to_id: null, from_anchor: null, to_anchor: null,
  from_point: null, to_point: null, style: 'straight', label: { s: '', marks: [] }, ...fields,
});

// Every segment of an elbow route is horizontal or vertical.
const rightAngles = (pts) => pts.slice(1).every((p, i) => p[0] === pts[i][0] || p[1] === pts[i][1]);
// Whether a route passes through the inside of a box.
function enters(pts, box) {
  for (let i = 1; i < pts.length; i++) {
    for (let k = 0.05; k < 1; k += 0.05) {
      const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k;
      const y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k;
      if (x > box.x + 1 && x < box.x + box.w - 1 && y > box.y + 1 && y < box.y + box.h - 1) return true;
    }
  }
  return false;
}

test('anchors sit in the middle of each side', () => {
  assert.deepEqual(anchorPoint(A, 'top'), [100, 0]);
  assert.deepEqual(anchorPoint(A, 'right'), [200, 50]);
  assert.deepEqual(anchorPoint(A, 'bottom'), [100, 100]);
  assert.deepEqual(anchorPoint(A, 'left'), [0, 50]);
  assert.equal(nearestAnchor(A, 190, 60), 'right');
  assert.equal(nearestAnchor(A, 90, -5), 'top');
});

test('without an anchor, the side facing the other end is used (as the server does)', () => {
  assert.equal(facing(A, [1000, 60]), 'right');
  assert.equal(facing(A, [-1000, 60]), 'left');
  assert.equal(facing(A, [100, 500]), 'bottom');
  // b's centre (450, 350) sees a's centre (100, 50) 350 left and 300 up: left.
  assert.equal(facing(B, [100, 50]), 'left');
  // a is wide: b, 350 right and 300 down from its centre, is past its bottom
  // corner's diagonal, so a's bottom side faces it.
  const ends = arrowEnds(arrow({ from_id: 'a', to_id: 'b' }), boxOf);
  assert.equal(ends.from.anchor, 'bottom');
  assert.deepEqual(ends.from.dir, [0, 1]);
  assert.equal(ends.to.anchor, 'left');
});

test('a straight arrow joins its two ends, attached or free', () => {
  assert.deepEqual(routeOf(arrow({ from_id: 'a', from_anchor: 'bottom', to_point: [9, 900] }), boxOf), [[100, 100], [9, 900]]);
  assert.deepEqual(routeOf(arrow({ from_point: [1, 2], to_point: [3, 4] }), boxOf), [[1, 2], [3, 4]]);
});

test('an end on a missing element gives no route', () => {
  assert.equal(routeOf(arrow({ from_id: 'gone', to_point: [0, 0] }), boxOf), null);
  assert.equal(routeOf(arrow({ from_point: [0, 0] }), boxOf), null);
});

test('elbow routes leave each element straight out, turn at right angles and never cut through an end', () => {
  const cases = [
    ['right', 'left'], ['right', 'top'], ['bottom', 'top'], ['left', 'right'], ['top', 'bottom'], ['left', 'left'], ['top', 'top'],
  ];
  for (const [fa, ta] of cases) {
    const pts = routeOf(arrow({ from_id: 'a', to_id: 'b', from_anchor: fa, to_anchor: ta, style: 'elbow' }), boxOf);
    const msg = `${fa} -> ${ta}: ${JSON.stringify(pts)}`;
    assert.ok(rightAngles(pts), msg);
    assert.deepEqual(pts[0], anchorPoint(A, fa), msg);
    assert.deepEqual(pts[pts.length - 1], anchorPoint(B, ta), msg);
    assert.ok(!enters(pts, A) && !enters(pts, B), msg);
    assert.ok(pts.length >= 3 && pts.length <= 7, msg);
  }
});

test('an elbow route goes round when the ends face away from each other', () => {
  // From a's left side to b's right side: both stubs point away.
  const pts = routeOf(arrow({ from_id: 'a', to_id: 'b', from_anchor: 'left', to_anchor: 'right', style: 'elbow' }), boxOf);
  assert.deepEqual(pts[1], [-ARROW_GAP, 50]);
  assert.deepEqual(pts[pts.length - 2], [500 + ARROW_GAP, 350]);
  assert.ok(!enters(pts, A) && !enters(pts, B));
});

test('an elbow route between two free points has one bend', () => {
  const pts = elbowRoute({ pt: [0, 0], dir: null, box: null }, { pt: [100, 50], dir: null, box: null });
  assert.equal(pts.length, 3);
  assert.ok(rightAngles(pts));
});

test('simplify drops repeats and points along a straight run', () => {
  assert.deepEqual(simplify([[0, 0], [0, 0], [5, 0], [10, 0], [10, 5]]), [[0, 0], [10, 0], [10, 5]]);
  // A turn back is kept, so the route never hides a reversal.
  assert.deepEqual(simplify([[0, 0], [10, 0], [5, 0]]), [[0, 0], [10, 0], [5, 0]]);
});

test('the label sits half way along the route', () => {
  const pts = [[0, 0], [100, 0], [100, 100]];
  assert.equal(routeLength(pts), 200);
  assert.deepEqual(midPoint(pts), [100, 0]);
  assert.deepEqual(midPoint([[0, 0], [0, 40]]), [0, 20]);
  assert.deepEqual(midPoint([[5, 5], [5, 5]]), [5, 5]);
});

test('distance to a route and its box', () => {
  const pts = [[0, 0], [100, 0], [100, 100]];
  assert.equal(distToRoute(pts, 50, 6), 6);
  assert.equal(distToRoute(pts, 106, 50), 6);
  assert.equal(distToRoute(pts, -3, -4), 5);
  // Both free ends on one spot leave a route of one point, still hit there.
  assert.equal(distToRoute([[10, 10]], 13, 14), 5);
  assert.deepEqual(routeBox(pts), { x: 0, y: 0, w: 100, h: 100 });
});

test('the arrowhead points along the last segment', () => {
  const [tip, l, r] = headOf([[0, 0], [100, 0]], 12);
  assert.deepEqual(tip, [100, 0]);
  assert.deepEqual([l[0], r[0]], [88, 88]);
  assert.equal(Math.abs(l[1]), 6);
  assert.equal(headOf([[3, 3], [3, 3]]), null);
});

test('an end attaches to an element, on a dot\'s side when near it, else stays free', () => {
  const sticky = { id: 's', type: 'sticky', locked: false };
  assert.deepEqual(endAt(sticky, A, 195, 40, null, 16), { id: 's', anchor: 'right' });
  // Away from every dot: no side, so the side facing the other end is used.
  assert.deepEqual(endAt(sticky, A, 100, 50, null, 16), { id: 's', anchor: null });
  assert.deepEqual(endAt(null, null, 10.4, 20.6), { point: [10, 21] });
  // Not to a locked element, another arrow, or the element the other end is on.
  assert.deepEqual(endAt({ ...sticky, locked: true }, A, 195, 40), { point: [195, 40] });
  assert.deepEqual(endAt({ id: 'r', type: 'arrow' }, A, 195, 40), { point: [195, 40] });
  assert.deepEqual(endAt(sticky, A, 195, 40, 's'), { point: [195, 40] });
  assert.equal(attachable(null), false);
});

test('end fields, new arrows and their box', () => {
  assert.deepEqual(endFields('from', { id: 's', anchor: 'top' }), { from_id: 's', from_anchor: 'top', from_point: null });
  assert.deepEqual(endFields('to', { point: [1, 2] }), { to_id: null, to_anchor: null, to_point: [1, 2] });
  const store = makeStore();
  const el = newArrow(store, { id: 's', anchor: 'right' }, { point: [5, 6] }, 'elbow');
  assert.equal(el.type, 'arrow');
  assert.equal(el.style, 'elbow');
  assert.deepEqual(el.label, { s: '', marks: [] });
  assert.equal(el.id.length, 20);
  assert.deepEqual(boxFields({ x: 0.4, y: 1.6, w: 0, h: 10.2 }), { x: 0, y: 2, w: 1, h: 10 });
  // A very long arrow's box stays within the server's limits.
  assert.deepEqual(boxFields({ x: -20000000, y: 0, w: 250000, h: 5 }), { x: -10000000, y: 0, w: 100000, h: 5 });
  assert.deepEqual(endFields('to', { point: [20000000.4, -3] }).to_point, [10000000, -3]);
});

test('moving an arrow moves its free ends only', () => {
  const el = arrow({ from_id: 'a', from_anchor: 'right', to_point: [10, 10] });
  assert.deepEqual(movedArrow(el, 5.4, -2.2), { to_point: [15, 8] });
  assert.deepEqual(movedArrow(el, 0.25, 0, false), { to_point: [10.25, 10] });
  assert.deepEqual(movedArrow(arrow({ from_id: 'a', to_id: 'b' }), 5, 5), {});
});

test('a delete leaves free ends where the arrows were drawn', () => {
  const arrows = [
    arrow({ id: 'p', from_id: 'a', to_id: 'b' }),
    arrow({ id: 'q', from_id: 'a', to_point: [0, 0] }),
    arrow({ id: 'r', from_id: 'b', to_id: 'c', locked: true }),
    arrow({ id: 'gone', from_id: 'a', to_id: 'b' }),
  ];
  const pointOf = (a, end) => (end === 'from' ? [1, 1] : [9, 9]);
  const changes = freeEnds(arrows, new Set(['a', 'gone']), pointOf, (a) => a.locked);
  assert.deepEqual(changes, [
    { op: 'set', id: 'p', fields: { from_id: null, from_anchor: null, from_point: [1, 1] } },
    { op: 'set', id: 'q', fields: { from_id: null, from_anchor: null, from_point: [1, 1] } },
  ]);
  const both = freeEnds([arrow({ id: 'p', from_id: 'a', to_id: 'b' })], new Set(['a', 'b']), pointOf);
  assert.deepEqual(both[0].fields, { from_id: null, from_anchor: null, from_point: [1, 1], to_id: null, to_anchor: null, to_point: [9, 9] });
});

test('a level arrow is hit just above its line, though its box is no taller than the line', () => {
  const el = arrow({ id: 'p', from_point: [0, 100], to_point: [200, 100], z: 'a0' });
  const store = { get: (id) => (id === 'p' ? el : null) };
  const grid = new SpatialGrid();
  grid.set('p', routeBox([[0, 100], [200, 100]]));
  const near = (a, bx, by, tol) => distToRoute([[0, 100], [200, 100]], bx, by) <= Math.max(tol, 6);
  assert.equal(hitTest(store, grid, 100, 99.5, 0, near, 6)?.id, 'p');
  assert.equal(hitTest(store, grid, 100, 95, 0, near, 6)?.id, 'p');
  assert.equal(hitTest(store, grid, 100, 90, 0, near, 6), null);
  assert.equal(hitTest(store, grid, 100, 100, 0), null, 'without near, arrows are never hit');
});

// --- Spec #178, part E: a branch back below a row (whiteboard-frontend.md, section 9).
// A Pana's flow puts its steps in one row; the "No" branch goes from the
// bottom of a later step back to the bottom of an earlier one, as SKILL.md's
// flow example sends it.
{
  const row = {
    first: { x: 0, y: 0, w: 200, h: 200 },     // a rectangle
    middle: { x: 280, y: 0, w: 200, h: 200 },  // a diamond (its drawn box)
    last: { x: 560, y: 0, w: 200, h: 120 },    // shorter than the others
  };
  const rowOf = (id) => row[id] || null;
  const rowBottom = Math.max(...Object.values(row).map((b) => b.y + b.h));
  const back = (fields) => arrow({ from_id: 'last', to_id: 'first', style: 'elbow', label: { s: 'No', marks: [] }, ...fields });

  test('a branch back with bottom anchors runs below the row, crossing no step, its label below the row', () => {
    const pts = routeOf(back({ from_anchor: 'bottom', to_anchor: 'bottom' }), rowOf);
    assert.ok(rightAngles(pts), JSON.stringify(pts));
    for (const [name, box] of Object.entries(row)) assert.equal(enters(pts, box), false, `${name}: ${JSON.stringify(pts)}`);
    assert.deepEqual(pts[0], [660, 120]);
    assert.deepEqual(pts[pts.length - 1], [100, 200]);
    const [, labelY] = midPoint(pts);
    assert.ok(labelY > rowBottom, `label at y ${labelY}, row bottom ${rowBottom}`);
  });

  test('the same branch without anchors runs through the middle step', () => {
    for (const style of ['elbow', 'straight']) {
      const pts = routeOf(back({ style }), rowOf);
      assert.equal(enters(pts, row.middle), true, `${style}: ${JSON.stringify(pts)}`);
    }
  });
}
