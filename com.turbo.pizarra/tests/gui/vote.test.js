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

// #169, the voting review fixes: the read-only gate, the grace send, the clock
// pill, hearts, the pointer, the winners and the results text, the strings.
import { boardReadOnly, makeGraceSend, clockPill, voteCursor, ideaName, resultsText } from '../../gui/votemode.js';
import { heartPoints, onHeart, heartPath, winnerIds, winnerFrame, WINNER_BORDER } from '../../gui/canvas/draw/vote.js';
import { heartCursor } from '../../gui/ui/votecursor.js';
import { boardMenuItems } from '../../gui/ui/menu.js';
import { VOTE_TIP, voteTipDue, seenTips, markTipsSeen, TIPS_KEY } from '../../gui/ui/tips.js';
import { makeT } from '../../gui/i18n.js';
import { makeStore } from '../../gui/store.js';
import { makeSync } from '../../gui/sync.js';
import { PEOPLE } from '../../gui/colors.js';
import { VOTE_START_GRACE_SECONDS } from '../../gui/limits.js';
import en from '../../gui/strings/en.js';
import es from '../../gui/strings/es.js';
import pt from '../../gui/strings/pt.js';

const running = (extra = {}) => ({ id: 'R1', prompt: 'P', votes_each: 3, mine: {}, left: 3, ends_in: null, closing_in: null, ...extra });
const ended = { id: 'R1', prompt: 'P', ended: true, totals: { a: 2 } };

test('the board is read-only while a round runs, and only then', () => {
  assert.equal(boardReadOnly(null), false);
  assert.equal(boardReadOnly(running()), true);
  assert.equal(boardReadOnly(running({ left: 0 })), true);
  assert.equal(boardReadOnly(ended), false, 'results on the board do not block');
  assert.equal(VOTE_START_GRACE_SECONDS, 5);
});

test('the grace send flushes once when a round is first seen, then sends nothing', () => {
  const g = makeGraceSend();
  assert.equal(g.see(null), false);
  assert.equal(g.maySend(null), true, 'no round: changes go');
  assert.equal(g.see(running()), true, 'first sight: close the editor and send');
  assert.equal(g.see(running({ left: 2 })), false, 'the same round again: nothing more');
  assert.equal(g.maySend(running()), true, 'the one call that carries the open edit');
  assert.equal(g.maySend(running()), false);
  assert.equal(g.maySend(running()), false);
  // The round ends: changes go again; a new round flushes again.
  assert.equal(g.see(ended), false);
  assert.equal(g.maySend(ended), true);
  assert.equal(g.see(running({ id: 'R2' })), true);
  assert.equal(g.maySend(running({ id: 'R2' })), true);
  assert.equal(g.maySend(running({ id: 'R2' })), false);
  // A refused send: dropped, with the Toast.
  assert.equal(g.refused('vote_running'), 'lost');
  assert.equal(g.refused('held'), null);
});

test('the sync loop sends the grace batch, then drops later changes as lost', async () => {
  let timers = [];
  const setTimer = (fn) => { timers.push(fn); return timers.length; };
  const run = async () => { const fns = timers; timers = []; for (const fn of fns) await fn(); };
  const store = makeStore();
  const sent = [];
  const errors = [];
  const api = {
    pull: async () => ({ version: 1, role: 'editor', changes: [], presence: [], reload: false }),
    sync: async (b, since, changes) => { sent.push(JSON.parse(changes)); return { version: 2, role: 'editor', changes: [], presence: [], reload: false, refused: [] }; },
  };
  const g = makeGraceSend();
  let vote = null;
  const sync = makeSync({ api, store, boardId: 'B', setTimer, clearTimer: () => {}, maySend: () => g.maySend(vote),
    onError: (err, ids) => errors.push([err.code, [...ids]]) });
  sync.start();
  // A round is seen; the open edit goes into the store as the board closes it.
  vote = running();
  assert.equal(g.see(vote), true);
  store.apply([{ op: 'create', el: { id: 'a', type: 'sticky', x: 0, y: 0, w: 1, h: 1, z: 'a0', text: { s: 'typed', marks: [] } } }]);
  await run();
  assert.equal(sent.length, 1, 'the typed text goes once');
  // Later, something still queued is not sent.
  store.apply([{ op: 'set', id: 'a', fields: { x: 5 } }]);
  sync.kick();
  await run();
  assert.equal(sent.length, 1);
  assert.deepEqual(errors, [['vote_running', ['a']]]);
  assert.equal(store.hasPending(), false);
  sync.stop();
});

test('the clock pill: hidden, running, warn, up and closing', () => {
  assert.deepEqual(clockPill({ running: false, left: 100 }), { kind: 'hidden' });
  assert.deepEqual(clockPill({ left: null, closing: null }), { kind: 'hidden' }, 'an untimed round shows no pill');
  assert.deepEqual(clockPill({ left: 161 }), { kind: 'running', seconds: 161 });
  assert.deepEqual(clockPill({ left: VOTE_WARN_S }), { kind: 'warn', seconds: VOTE_WARN_S });
  assert.deepEqual(clockPill({ left: 0 }), { kind: 'up' });
  assert.deepEqual(clockPill({ left: 100, closing: 8 }), { kind: 'closing', seconds: 8 }, 'timed and closing');
  assert.deepEqual(clockPill({ left: null, closing: 10 }), { kind: 'closing', seconds: 10 }, 'untimed: just for those seconds');
  const t = makeT('en');
  assert.equal(t('vote.closing', { time: clockText(10) }), 'Everyone has voted · 0:10');
});

test('hearts sit where the dots sat, with the same hit area, inside a dot', () => {
  const box = { x: 100, y: 100, w: 200, h: 200 };
  assert.deepEqual(heartPoints(box, 4), dotPoints(box, 4));
  for (const [x, y] of [[0, 0], [VOTE_DOT_R + VOTE_DOT_HIT - 0.5, 0], [VOTE_DOT_R + VOTE_DOT_HIT + 1, 0]]) {
    const [p] = dotPoints(box, 1);
    assert.equal(onHeart(box, 1, p.x - x, p.y - y), onDot(box, 1, p.x - x, p.y - y));
  }
  const p = { x: 50, y: 50 };
  const path = heartPath(p, VOTE_DOT_R);
  assert.equal(path[0][0], 'moveTo');
  assert.equal(path.at(-1)[0], 'closePath');
  const pts = path.flatMap(([, ...a]) => a.reduce((out, v, i) => (i % 2 ? [...out.slice(0, -1), [out.at(-1), v]] : [...out, v]), []));
  for (const [x, y] of pts) assert.ok(Math.abs(x - p.x) <= VOTE_DOT_R + 0.01 && Math.abs(y - p.y) <= VOTE_DOT_R + 0.01, `${x},${y}`);
  // No X any more.
  assert.equal(path.filter(([op]) => op === 'lineTo').length, 0);
});

test('the pointer: a heart over what I can vote on, take back over my heart, else the arrow', () => {
  const v = running({ left: 2 });
  for (const type of ['sticky', 'rect', 'ellipse', 'diamond', 'text']) {
    assert.equal(voteCursor({ vote: v, el: { type } }), 'heart', type);
    assert.equal(voteCursor({ vote: running({ left: 0 }), el: { type } }), 'default', `${type}, no votes left`);
  }
  for (const type of ['arrow', 'section', 'table']) assert.equal(voteCursor({ vote: v, el: { type } }), 'default', type);
  assert.equal(voteCursor({ vote: v, el: null }), 'default', 'empty board');
  assert.equal(voteCursor({ vote: v, onMyHeart: true, el: null }), 'take-back');
  assert.equal(voteCursor({ vote: running({ left: 0 }), onMyHeart: true }), 'take-back', 'a vote can be taken back with none left');
  assert.equal(voteCursor({ vote: v, el: { type: 'sticky' }, timeUp: true }), 'default');
  assert.equal(voteCursor({ vote: ended, el: { type: 'sticky' } }), 'default');
  // The heart is drawn in my people colour.
  assert.match(heartCursor('heart', 'teal'), new RegExp(encodeURIComponent(PEOPLE.teal)));
  assert.match(heartCursor('heart', 'teal'), /, pointer$/);
  assert.match(heartCursor('take-back', 'red'), new RegExp(encodeURIComponent(PEOPLE.red)));
  assert.equal(heartCursor('default', 'teal'), 'default');
});

test('winners: the single highest total, ties included, with a 2 px border', () => {
  assert.deepEqual([...winnerIds({ a: 3, b: 5, c: 1 })], ['b']);
  assert.deepEqual([...winnerIds({ a: 4, b: 4, c: 1 })].sort(), ['a', 'b']);
  assert.equal(winnerIds({}).size, 0);
  assert.equal(winnerIds(null).size, 0);
  assert.equal(WINNER_BORDER, 2);
  assert.deepEqual(winnerFrame({ x: 10, y: 20, w: 100, h: 50 }), [9, 19, 102, 52]);
});

test('the winner is drawn with a thin border and no wash; the PNG keeps neutral pills', async () => {
  const { drawVotes } = await import('../../gui/canvas/draw/vote.js');
  const calls = [];
  const ctx = new Proxy({}, {
    get(target, k) {
      if (k in target) return target[k];
      if (k === 'measureText') return () => ({ width: 10 });
      return (...a) => calls.push([k, ...a]);
    },
    set(target, k, v) { if (k === 'globalAlpha' || k === 'lineWidth') calls.push([k, v]); target[k] = v; return true; },
  });
  const tokens = { font: 'sans', surface: '#fff', text: '#000', accent: '#00f', success: '#0a0', borderStrong: '#999' };
  drawVotes(ctx, tokens, { mine: null, totals: { a: 5, b: 2 }, top: new Set(), winners: new Set(['a']) }, () => ({ x: 0, y: 0, w: 100, h: 100 }));
  assert.ok(!calls.some(([k, v]) => k === 'globalAlpha' && v < 1), 'no wash');
  assert.ok(calls.some(([k, v]) => k === 'lineWidth' && v === 2));
  assert.ok(calls.some(([k, s]) => k === 'fillText' && s === '★ 5'));
  assert.ok(calls.some(([k, s]) => k === 'fillText' && s === '2'));
  // png.js passes no winners: neutral pills for everyone.
  calls.length = 0;
  drawVotes(ctx, tokens, { mine: null, totals: { a: 5, b: 2 }, top: new Set() }, () => ({ x: 0, y: 0, w: 100, h: 100 }));
  assert.ok(!calls.some(([k, s]) => k === 'fillText' && String(s).includes('★')));
});

test('the results text: one idea, a tie, at most three, first line and 40 characters', () => {
  const t = makeT('en');
  const texts = { a: 'Ship the mobile view', b: 'Faster reviews', c: 'Pair more', d: 'Fewer meetings',
    long: 'A very long idea that goes on and on past forty characters\nand a second line' };
  const textOf = (id) => texts[id];
  const one = { a: 5, b: 2 };
  assert.equal(resultsText(t, one, textOf, winnerIds(one)), 'Vote ended. Most votes: Ship the mobile view (5)');
  const two = { a: 4, b: 4, c: 1 };
  assert.equal(resultsText(t, two, textOf, winnerIds(two)), 'Vote ended. Most votes, tied: Ship the mobile view, Faster reviews (4)');
  const four = { a: 3, b: 3, c: 3, d: 3 };
  const four4 = resultsText(t, four, textOf, winnerIds(four));
  assert.equal(four4, 'Vote ended. Most votes, tied: Ship the mobile view, Faster reviews, Pair more (3)');
  const long = { long: 2 };
  const line = resultsText(t, long, textOf, winnerIds(long));
  const name = ideaName(texts.long);
  assert.ok(name.length <= 40, name);
  assert.ok(!name.includes('\n') && !name.includes('second line'));
  assert.equal(line, `Vote ended. Most votes: ${name} (2)`);
  assert.equal(resultsText(t, {}, textOf, winnerIds({})), null);
  assert.equal(makeT('es')('vote.winners', { names: 'A', n: 5 }), 'Votación terminada. Más votos: A (5)');
  for (const lang of ['en', 'es', 'pt']) {
    const tt = makeT(lang);
    assert.doesNotMatch(tt('vote.winners', { names: 'A', n: 1 }) + tt('vote.winners_tied', { names: 'A', n: 1 }), /Winner|Ganador|Vencedor/i);
  }
});

test('the board menu greys out rename while a round runs', () => {
  const t = (k) => k;
  const rename = (o) => boardMenuItems(t, 'owner', o).find((i) => i.value === 'rename');
  assert.ok(!rename({}).disabled);
  assert.equal(rename({ readOnly: true }).disabled, true);
});

test('the voting tip shows once per browser, even after the old tips were all seen', () => {
  const mem = new Map();
  const store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  assert.equal(VOTE_TIP.text, 'tips.vote');
  assert.equal(voteTipDue(seenTips(store)), true);
  mem.set(TIPS_KEY, 'done');
  assert.equal(voteTipDue(seenTips(store)), true, 'the board tips seen: the voting tip still shows once');
  markTipsSeen([VOTE_TIP.id], store);
  assert.equal(voteTipDue(seenTips(store)), false);
  assert.ok(seenTips(store).has('sticky'));
});

test('the voting strings of #169 are in English, Spanish and Portuguese; the old ones are gone', () => {
  const added = ['vote.winners', 'vote.winners_tied', 'vote.closing', 'vote.timeLimit', 'vote.read_only',
    'vote.take_back', 'vote.change_lost', 'tips.vote'];
  for (const strings of [en, es, pt]) {
    for (const k of added) assert.ok(strings[k] && strings[k].trim(), k);
    // vote.noLimit came back in #215, as the time picker's "No limit" preset.
    for (const k of ['vote.how', 'vote.leave', 'vote.time_limit', 'vote.help', 'vote.minutesHelp']) assert.equal(strings[k], undefined, k);
  }
  for (const k of added) {
    assert.notEqual(es[k], en[k], k);
    assert.notEqual(pt[k], en[k], k);
  }
  assert.equal(en['vote.read_only'], 'Not while a vote is running');
  assert.equal(en['vote.take_back'], 'Click to take back');
  assert.equal(en['vote.change_lost'], 'A vote started. Your last change was not saved.');
  assert.equal(en['tips.vote'], 'Click an idea to give it a heart. Click your heart to take it back.');
  assert.equal(en['vote.timeLimit'], 'Time limit');
});
