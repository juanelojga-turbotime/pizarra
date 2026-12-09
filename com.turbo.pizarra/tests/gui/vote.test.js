// Step 10: voting on the overlay (whiteboard-frontend.md, section 10, "Voting mode"):
// my tint, where my dots sit and which one is hit, the highlighted results, and
// the vote calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VOTABLE, tintOf, dotPoints, onDot, topIds } from '../../gui/canvas/draw/vote.js';
import { makeApi } from '../../gui/api.js';
import { VOTE_DOT_R, VOTE_DOT_GAP, VOTE_DOT_HIT, VOTE_WARN_S, VOTE_MINUTES, MAX_VOTE_MINUTES } from '../../gui/limits.js';
import { clockText, phaseOf, makeDeadline } from '../../gui/votetimer.js';

test('my tint is the one the server gives my presence', () => {
  // Values from backend core/presence.py, color_of.
  const expected = { admin: 'purple', user_ana: 'blue', user_mia: 'yellow', 'ñandú-1': 'green', u_0123456789abcdef: 'pink' };
  for (const [id, tint] of Object.entries(expected)) assert.equal(tintOf(id), tint, id);
});

test('stickies, shapes and text boxes can get votes; arrows, sections and tables cannot', () => {
  for (const type of ['sticky', 'rect', 'ellipse', 'diamond', 'text']) assert.ok(VOTABLE.has(type), type);
  for (const type of ['arrow', 'section', 'table']) assert.ok(!VOTABLE.has(type), type);
});

test('dots start at the top-right corner and wrap on a narrow element', () => {
  const step = 2 * VOTE_DOT_R + VOTE_DOT_GAP;
  const inset = VOTE_DOT_GAP + VOTE_DOT_R;
  const wide = dotPoints({ x: 0, y: 0, w: 200, h: 200 }, 3);
  assert.deepEqual(wide, [0, 1, 2].map((i) => ({ x: 200 - inset - i * step, y: inset })));
  const narrow = dotPoints({ x: 10, y: 20, w: 2 * step + VOTE_DOT_GAP, h: 100 }, 5);
  assert.deepEqual(narrow.map((p) => p.y), [0, 0, 1, 1, 2].map((r) => 20 + inset + r * step));
  assert.equal(dotPoints({ x: 0, y: 0, w: 1, h: 1 }, 2).length, 1, 'one dot at least, never past the box');
  // Five dots on a box with room for two rows of two: four are drawn, inside it.
  const small = dotPoints({ x: 0, y: 0, w: 2 * step + VOTE_DOT_GAP, h: 2 * step + VOTE_DOT_GAP }, 5);
  assert.equal(small.length, 4);
  assert.ok(small.every((p) => p.y + VOTE_DOT_R <= 2 * step + VOTE_DOT_GAP));
});

test('a click on a dot is found, a click beside the dots is not', () => {
  const box = { x: 100, y: 100, w: 200, h: 200 };
  const [p] = dotPoints(box, 1);
  assert.ok(onDot(box, 1, p.x, p.y));
  assert.ok(onDot(box, 1, p.x + VOTE_DOT_R, p.y));
  assert.ok(!onDot(box, 1, 150, 200));
  assert.ok(!onDot(box, 0, p.x, p.y));
});

test('dots are at least 10 pixels across, with a larger area to take a vote back (issue #42)', () => {
  assert.ok(2 * VOTE_DOT_R >= 10);
  assert.ok(2 * (VOTE_DOT_R + VOTE_DOT_HIT) >= 20);
  const box = { x: 0, y: 0, w: 200, h: 200 };
  const [p] = dotPoints(box, 1);
  assert.ok(onDot(box, 1, p.x - VOTE_DOT_R - VOTE_DOT_HIT + 0.5, p.y), 'just outside the dot still counts');
  assert.ok(!onDot(box, 1, p.x - VOTE_DOT_R - VOTE_DOT_HIT - 1, p.y));
});

test('a click outside the element, or on a small element away from the dot, never takes a vote back', () => {
  const box = { x: 0, y: 0, w: 200, h: 200 };
  const [p] = dotPoints(box, 1);
  // Just past the right edge, on a neighbour: within reach of the dot, but outside the box.
  assert.ok(!onDot(box, 1, box.w + 1, p.y));
  assert.ok(!onDot(box, 1, p.x, -1));
  // A small element (zoomed out): only the dot itself counts, not the extra distance.
  const tiny = { x: 0, y: 0, w: 30, h: 30 };
  const [q] = dotPoints(tiny, 1);
  assert.ok(onDot(tiny, 1, q.x, q.y));
  assert.ok(!onDot(tiny, 1, q.x - VOTE_DOT_R - 2, q.y));
  // A very small element: the dot spills past its edge, and that part still takes the vote back.
  const speck = { x: 0, y: 0, w: 8, h: 8 };
  const [s] = dotPoints(speck, 1);
  assert.ok(s.x < speck.x || s.y > speck.y + speck.h);
  assert.ok(onDot(speck, 1, s.x, s.y));
  assert.ok(!onDot(speck, 1, s.x - VOTE_DOT_R - 1, s.y));
});

test('the three highest totals are highlighted, ties included', () => {
  assert.deepEqual([...topIds({ a: 5, b: 4, c: 4, d: 2 })].sort(), ['a', 'b', 'c']);
  assert.deepEqual([...topIds({ a: 5, b: 3, c: 3, d: 3, e: 1 })].sort(), ['a', 'b', 'c', 'd']);
  assert.deepEqual([...topIds({ a: 1 })], ['a']);
  assert.deepEqual([...topIds({})], []);
  assert.deepEqual([...topIds(null)], []);
});

test('the vote calls send what the manifest declares, never as a Pana', async () => {
  const sent = [];
  const trick = { sendEvent: async (name, input) => { sent.push([name, input]); return { ok: true, vote: null }; } };
  const api = makeApi(trick, { log: {} });
  await api.startVote('B'.repeat(16), 'Which first?', 3, 5);
  await api.vote('B'.repeat(16), 'e'.repeat(20), -1);
  await api.endVote('B'.repeat(16));
  await api.clearVoteResults('B'.repeat(16));
  assert.deepEqual(sent, [
    ['start_vote', { board_id: 'B'.repeat(16), prompt: 'Which first?', votes_each: 3, minutes: 5 }],
    ['vote', { board_id: 'B'.repeat(16), element_id: 'e'.repeat(20), delta: -1, via: '' }],
    ['end_vote', { board_id: 'B'.repeat(16) }],
    ['clear_vote_results', { board_id: 'B'.repeat(16) }],
  ]);
});

// Step 14: the voting timer.
test('a round lasts 3 minutes unless changed, up to 60', () => {
  assert.equal(VOTE_MINUTES, 3);
  assert.equal(MAX_VOTE_MINUTES, 60);
});

test('the countdown reads minutes and seconds', () => {
  assert.equal(clockText(180), '3:00');
  assert.equal(clockText(161), '2:41');
  assert.equal(clockText(6.2), '0:07', 'a part of a second still shows as a second');
  assert.equal(clockText(3600), '60:00');
  assert.equal(clockText(-3), '0:00');
});

test('the bar warns in the last seconds and says when time is up', () => {
  assert.equal(phaseOf(VOTE_WARN_S + 1), 'running');
  assert.equal(phaseOf(VOTE_WARN_S), 'warn');
  assert.equal(phaseOf(0.5), 'warn');
  assert.equal(phaseOf(0), 'up');
});

test('the deadline comes from ends_in and does not jump with each poll', () => {
  let now = 1000000;
  const d = makeDeadline({ now: () => now });
  d.update('r1', null);
  assert.equal(d.timed(), false);
  assert.equal(d.left(), null);
  d.update('r1', 180);
  assert.equal(d.left(), 180);
  now += 10000;
  assert.equal(d.left(), 170);
  // A poll rounds down a second: the deadline stays.
  d.update('r1', 169);
  assert.equal(d.left(), 170);
  // A poll that disagrees by more than 2 s moves it (a slow tab, a sleeping laptop).
  d.update('r1', 160);
  assert.equal(d.left(), 160);
  // A new round always takes its own deadline.
  d.update('r2', 171);
  assert.equal(d.left(), 171);
  now += 200000;
  assert.equal(d.left(), 0, 'never below zero');
  d.clear();
  assert.equal(d.left(), null);
});
