// #213: my vote marks are sticker hearts (whiteboard-frontend.md, section 10,
// "Voting mode"): where they sit and fan out, which one a click hits, the
// heart's shape, the pop and the drop, reduced motion, and the pointer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  heartPoints, onHeart, onHeartMiddle, heartCover, HEART_COVER_MAX, voteTarget, heartPath, drawVotes, makeHeartMotion, popScale, popTurn, burstDots, dropLook, HEART_OUTLINE,
} from '../../gui/canvas/draw/vote.js';
import { heartCursor } from '../../gui/ui/votecursor.js';
import { PEOPLE } from '../../gui/colors.js';
import {
  VOTE_HEART_R, VOTE_HEART_STEP, VOTE_HEART_IN, VOTE_HEART_HIT, VOTE_POP_MS, VOTE_POP_PEAK_MS, VOTE_DROP_MS,
} from '../../gui/limits.js';

test('a heart is about 34 pixels across with its outline, at any zoom', () => {
  const across = 2 * (VOTE_HEART_R + HEART_OUTLINE);
  assert.ok(across >= 32 && across <= 36, String(across));
  // The fan overlaps: two hearts closer than a heart is wide.
  assert.ok(VOTE_HEART_STEP < 2 * VOTE_HEART_R);
});

test('the first heart hangs over the top-right corner, the next ones fan out leftwards', () => {
  const [one] = heartPoints({ x: 0, y: 0, w: 200, h: 200 }, 1);
  assert.deepEqual([one.x, one.y], [200 - VOTE_HEART_IN, VOTE_HEART_IN]);
  assert.ok(one.x + VOTE_HEART_R > 200 && one.y - VOTE_HEART_R < 0, 'it hangs past the corner');
  const two = heartPoints({ x: 0, y: 0, w: 200, h: 200 }, 2);
  assert.equal(one.a, two[0].a, 'the corner heart keeps its tilt when a second comes, so it never snaps');
  assert.deepEqual(two.map((p) => p.x), [200 - VOTE_HEART_IN, 200 - VOTE_HEART_IN - VOTE_HEART_STEP]);
  assert.ok(two[0].a !== 0 && two[1].a !== 0 && Math.sign(two[0].a) !== Math.sign(two[1].a), 'two lean each their own way');
  assert.ok(two.every((p) => Math.abs(p.a) <= 15 * Math.PI / 180), 'slightly');
});

test('hearts wrap on a narrow element and never start past it', () => {
  const box = { x: 10, y: 20, w: 2 * VOTE_HEART_IN + VOTE_HEART_STEP, h: 100 };
  const pts = heartPoints(box, 5);
  assert.deepEqual(pts.map((p) => p.y), [0, 0, 1, 1, 2].map((r) => 20 + VOTE_HEART_IN + r * VOTE_HEART_STEP));
  assert.ok(pts.every((p) => p.x >= box.x && p.y <= box.y + box.h), 'every centre is inside the box');
  assert.equal(heartPoints({ x: 0, y: 0, w: 1, h: 1 }, 3).length, 1, 'one heart at least');
});

test('a click on a heart is found, also on the part past the corner; beside it is not', () => {
  const box = { x: 100, y: 100, w: 200, h: 200 };
  const [p] = heartPoints(box, 1);
  assert.ok(onHeart(box, 1, p.x, p.y));
  assert.ok(onHeart(box, 1, p.x + VOTE_HEART_R - 1, p.y), 'the part that hangs past the edge');
  assert.ok(onHeart(box, 1, p.x - VOTE_HEART_R - VOTE_HEART_HIT + 0.5, p.y), 'just outside the heart, inside the box');
  assert.ok(!onHeart(box, 1, p.x - VOTE_HEART_R - VOTE_HEART_HIT - 1, p.y));
  assert.ok(!onHeart(box, 1, p.x + VOTE_HEART_R + 2, p.y), 'outside the box only the heart itself counts');
  assert.ok(!onHeart(box, 1, 150, 200));
  assert.ok(!onHeart(box, 0, p.x, p.y));
  // A small element (zoomed out): inside it only the middle of the heart takes
  // a vote back, so most of it still adds one; the overhang still counts.
  const tiny = { x: 0, y: 0, w: 30, h: 30 };
  const [q] = heartPoints(tiny, 1);
  assert.ok(onHeart(tiny, 1, q.x, q.y));
  assert.ok(!onHeart(tiny, 1, q.x - VOTE_HEART_R + 2, q.y + 6), 'the edge of the heart inside a small box adds a vote');
  assert.ok(!onHeart(tiny, 1, 10, 20), 'most of a small box adds a vote');
  assert.ok(onHeart(tiny, 1, q.x + 8, q.y - 8), 'the overhang past the corner');
});

test('a short, wide element keeps the whole heart; only one small both ways shrinks it', () => {
  const text = { x: 0, y: 0, w: 200, h: 32 };
  const [p] = heartPoints(text, 1);
  assert.ok(onHeart(text, 1, p.x, p.y + 11), 'the lower part of the heart on a text box');
});

test('the middle of the corner heart is found, its rim is not', () => {
  const box = { x: 0, y: 0, w: 200, h: 200 };
  const [p] = heartPoints(box, 1);
  assert.ok(onHeartMiddle(box, 1, p.x + 5, p.y - 5));
  assert.ok(!onHeartMiddle(box, 1, p.x + VOTE_HEART_R - 2, p.y));
  assert.ok(!onHeartMiddle(box, 0, p.x, p.y));
});

test('a short element crowded with hearts keeps most of itself for adding votes', () => {
  const box = { x: 0, y: 0, w: 70, h: 25 };
  assert.ok(heartCover(box, 3) > HEART_COVER_MAX);
  const pts = heartPoints(box, 3);
  // Below the middle of the middle heart: once a take-back, now a fourth vote.
  assert.ok(!onHeart(box, 3, pts[1].x, pts[1].y + 12));
  assert.ok(onHeart(box, 3, pts[1].x, pts[1].y + 3), 'the middle of each heart still takes it back');
  // One heart on a 59x59 element covers little of it: the whole heart counts.
  const one = { x: 0, y: 0, w: 59, h: 59 };
  assert.ok(heartCover(one, 1) <= HEART_COVER_MAX);
  const [p] = heartPoints(one, 1);
  assert.ok(onHeart(one, 1, p.x - 12, p.y + 6));
});

test('one more heart eases the reach of the others, never halves it at once', () => {
  const box = { x: 0, y: 0, w: 70, h: 40 };
  const reachOf = (n) => {
    const [p] = heartPoints(box, n);
    let r = 0;
    // Straight down from the corner heart, away from the others in the fan.
    while (r < 25 && onHeart(box, n, p.x, p.y + r)) r += 0.25;
    return r;
  };
  const two = reachOf(2);
  const three = reachOf(3);
  assert.ok(three < two, 'more hearts, less reach');
  assert.ok(three > two * 0.6, `no sudden halving: ${two} -> ${three}`);
});

test('voteTarget: the last-drawn heart wins, a neighbour keeps its click, a zone behind does not', () => {
  const A = { x: 0, y: 100, w: 200, h: 200 };
  const B = { x: 210, y: 100, w: 200, h: 200 };
  const boxes = { a: A, b: B };
  const boxOf = (id) => boxes[id] || null;
  const [pa] = heartPoints(A, 1);
  // On my heart, nothing else under it: take back.
  assert.deepEqual(voteTarget({ a: 1 }, boxOf, null, pa.x, pa.y, 3), { id: 'a', delta: -1 });
  // Nothing of mine there: add to what is under the pointer.
  assert.deepEqual(voteTarget({ a: 1 }, boxOf, { id: 'b', type: 'sticky', box: B }, 300, 200, 3), { id: 'b', delta: 1 });
  // The rim of A's corner heart over neighbour B: B gets the vote.
  const rim = [pa.x + 13, pa.y];
  assert.ok(rim[0] > A.x + A.w);
  const underB = { id: 'b', type: 'sticky', box: B };
  assert.deepEqual(voteTarget({ a: 1 }, boxOf, underB, ...rim, 3), { id: 'b', delta: 1 });
  // ...but not with no votes left, nor on the heart's middle.
  assert.deepEqual(voteTarget({ a: 1 }, boxOf, underB, ...rim, 0), { id: 'a', delta: -1 });
  assert.deepEqual(voteTarget({ a: 1 }, boxOf, underB, pa.x + 6, pa.y, 3), { id: 'a', delta: -1 });
  // ...nor over a zone behind A's corner (also when A pokes past its edge), nor over a section.
  const zone = { id: 'z', type: 'rect', box: { x: -50, y: 50, w: 600, h: 400 } };
  assert.deepEqual(voteTarget({ a: 1 }, boxOf, zone, ...rim, 3), { id: 'a', delta: -1 });
  const partZone = { id: 'z', type: 'rect', box: { x: 3, y: 50, w: 600, h: 400 } };
  assert.deepEqual(voteTarget({ a: 1 }, boxOf, partZone, ...rim, 3), { id: 'a', delta: -1 });
  assert.deepEqual(voteTarget({ a: 1 }, boxOf, { id: 's', type: 'section', box: null }, ...rim, 3), { id: 'a', delta: -1 });
  // B's own heart under A's overhang: B's vote is taken back, not a new one added.
  const N = { x: 100, y: 84, w: 110, h: 14 }; // a flat idea just above A's top-right corner, clear of it
  const both = { a: A, n: N };
  const at = [205, 95]; // outside A, inside N, on A's corner heart rim and on N's own heart
  assert.ok(onHeart(A, 1, ...at) && !onHeartMiddle(A, 1, ...at) && onHeart(N, 1, ...at));
  assert.deepEqual(voteTarget({ n: 1, a: 1 }, (id) => both[id], { id: 'n', type: 'text', box: N }, ...at, 3), { id: 'n', delta: -1 });
  // Overlapping hearts of two elements: the one drawn last (on top) wins.
  const D = { x: 0, y: 100, w: 200, h: 200 };
  const E = { x: 0, y: 100, w: 200, h: 200 };
  const [pd] = heartPoints(D, 1);
  assert.deepEqual(voteTarget({ d: 1, e: 1 }, (id) => ({ d: D, e: E })[id], null, pd.x, pd.y, 3), { id: 'e', delta: -1 });
});

test('outside the box only the corner heart counts: the fan never takes a neighbour\'s click', () => {
  const box = { x: 0, y: 100, w: 200, h: 200 };
  const pts = heartPoints(box, 3);
  assert.ok(onHeart(box, 3, pts[0].x, box.y - 8), 'over the corner');
  assert.ok(!onHeart(box, 3, pts[2].x, box.y - 8), 'above the fan, on a neighbour');
  assert.ok(onHeart(box, 3, pts[2].x, pts[2].y), 'the fanned heart inside the box');
});

test('the heart path stays inside its square, with no X', () => {
  const p = { x: 50, y: 50 };
  const path = heartPath(p, VOTE_HEART_R);
  assert.equal(path[0][0], 'moveTo');
  assert.equal(path.at(-1)[0], 'closePath');
  const pts = path.flatMap(([, ...a]) => a.reduce((out, v, i) => (i % 2 ? [...out.slice(0, -1), [out.at(-1), v]] : [...out, v]), []));
  for (const [x, y] of pts) assert.ok(Math.abs(x - p.x) <= VOTE_HEART_R + 0.01 && Math.abs(y - p.y) <= VOTE_HEART_R + 0.01, `${x},${y}`);
  assert.equal(path.filter(([op]) => op === 'lineTo').length, 0);
});

test('the pop: 0, about 1.3 at its peak, a dip to 0.9, then 1; a burst that fades', () => {
  assert.equal(popScale(0), 0);
  assert.ok(Math.abs(popScale(VOTE_POP_PEAK_MS) - 1.3) < 0.01);
  assert.ok(VOTE_POP_PEAK_MS >= 100 && VOTE_POP_PEAK_MS <= 140);
  const dip = Math.min(...Array.from({ length: 50 }, (_, i) => popScale(VOTE_POP_PEAK_MS + i * (VOTE_POP_MS - VOTE_POP_PEAK_MS) / 50)));
  assert.ok(Math.abs(dip - 0.9) < 0.02, String(dip));
  assert.equal(popScale(VOTE_POP_MS), 1);
  assert.equal(popTurn(VOTE_POP_MS), 0);
  const p = { x: 0, y: 0 };
  assert.equal(burstDots(p, 60).length, 5);
  assert.ok(burstDots(p, 200).every((d) => d.alpha < burstDots(p, 60)[0].alpha));
  assert.equal(burstDots(p, VOTE_POP_MS).length, 0);
});

test('taking one back: it shrinks, drops and fades in about 160 ms', () => {
  assert.deepEqual(dropLook(0), { scale: 1, dy: 0, alpha: 1 });
  assert.equal(VOTE_DROP_MS, 160);
  const end = dropLook(VOTE_DROP_MS);
  assert.ok(end.scale < 1 && end.dy > 0 && end.alpha === 0);
});

test('motion: a heart added pops, one taken back drops; the first look and reduced motion start nothing', () => {
  const m = makeHeartMotion();
  m.see({ a: 1 }, 0);
  assert.equal(m.busy(), false, 'the first look is what was there');
  m.see({ a: 2 }, 100);
  assert.equal(m.popAge('a', 1, 150), 50);
  assert.equal(m.popAge('a', 0, 150), null, 'the heart already there rests');
  m.see({ a: 2 }, 100 + VOTE_POP_MS);
  assert.equal(m.busy(), false, 'done');
  m.see({}, 1000);
  assert.deepEqual(m.drops().map(({ id, i, n }) => [id, i, n]), [['a', 0, 2], ['a', 1, 2]]);
  m.see({}, 1000 + VOTE_DROP_MS);
  assert.equal(m.busy(), false);
  // Reduced motion: hearts just appear and go.
  const r = makeHeartMotion();
  r.see({}, 0, true);
  r.see({ b: 1 }, 10, true);
  r.see({}, 20, true);
  assert.equal(r.busy(), false);
  // The round ends: nothing pops when the next one starts.
  r.see(null, 30);
  r.see({ c: 1 }, 40);
  assert.equal(r.busy(), false);
});

test('motion: a heart added back while it still drops stops the drop and pops', () => {
  const m = makeHeartMotion();
  m.see({ a: 1 }, 0);
  m.see({}, 10);
  assert.equal(m.drops().length, 1);
  m.see({ a: 1 }, 20);
  assert.equal(m.drops().length, 0, 'no ghost under the new heart');
  assert.equal(m.popAge('a', 0, 30), 10);
});

function recorder() {
  const calls = [];
  const ctx = new Proxy({}, {
    get(target, k) {
      if (k in target) return target[k];
      if (k === 'getTransform') return () => ({ a: 2 });
      if (k === 'measureText') return () => ({ width: 10 });
      return (...a) => calls.push([k, ...a]);
    },
    set(target, k, v) { calls.push([`=${String(k)}`, v]); target[k] = v; return true; },
  });
  return { ctx, calls };
}

test('a heart is drawn as a sticker: white outline with two shadows, my colour, a highlight', () => {
  const { ctx, calls } = recorder();
  const tokens = { font: 'sans', surface: '#fff', text: '#000', accent: '#00f' };
  drawVotes(ctx, tokens, { mine: { a: 1 }, tint: 'teal', totals: null }, () => ({ x: 0, y: 0, w: 100, h: 100 }));
  const set = (k) => calls.filter(([c]) => c === `=${k}`).map(([, v]) => v);
  assert.ok(set('fillStyle').includes('#FFFFFF'), 'white outline');
  assert.ok(set('fillStyle').includes(PEOPLE.teal), 'my colour');
  assert.equal(set('shadowColor').filter((c) => !c.endsWith(', 0)')).length, 2, 'two shadows');
  assert.ok(set('shadowBlur').includes(16), 'shadows scale with the device pixels');
  assert.ok(calls.some(([c]) => c === 'rotate'));
});

test('mid-pop the heart is drawn bigger, with burst dots; the export still has no hearts', () => {
  const { ctx, calls } = recorder();
  const tokens = { font: 'sans', surface: '#fff', text: '#000', accent: '#00f' };
  const m = makeHeartMotion();
  m.see({}, 0);
  m.see({ a: 1 }, 0);
  drawVotes(ctx, tokens, { mine: { a: 1 }, tint: 'teal', totals: null, motion: m, now: VOTE_POP_PEAK_MS },
    () => ({ x: 0, y: 0, w: 100, h: 100 }));
  assert.ok(calls.some(([c, x]) => c === 'scale' && Math.abs(x - 1.3) < 0.01), 'popped to 1.3');
  assert.equal(calls.filter(([c]) => c === 'arc').length, 5, 'five burst dots');
  // png.js passes only the totals: pills, no hearts.
  calls.length = 0;
  drawVotes(ctx, tokens, { mine: null, totals: { a: 2 }, top: new Set() }, () => ({ x: 0, y: 0, w: 100, h: 100 }));
  assert.ok(!calls.some(([c]) => c === 'rotate'));
  assert.ok(calls.some(([c, s]) => c === 'fillText' && s === '2'));
});

test('the pointer is the same sticker heart in my colour; take back keeps its minus', () => {
  const heart = decodeURIComponent(heartCursor('heart', 'teal'));
  assert.match(heart, new RegExp(PEOPLE.teal));
  assert.match(heart, /feDropShadow/);
  assert.match(heart, /radialGradient/);
  assert.match(heart, /stroke="#FFFFFF"/);
  assert.match(heart, /width="32" height="32"/);
  assert.match(heartCursor('heart', 'teal'), /\) 16 16, pointer$/);
  assert.match(decodeURIComponent(heartCursor('take-back', 'red')), /M8\.5 11\.5h7/);
  assert.equal(heartCursor('default', 'teal'), 'default');
});
