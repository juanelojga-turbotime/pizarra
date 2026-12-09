// Board cards 4/6 (issue #118): the "should I draw a thumbnail" rule, the
// keeper that draws on leaving or after 2 minutes idle, and the list cache that
// keeps the newer picture. No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeThumbCache, makeThumbKeeper, shouldDrawThumb, withFreshThumbs } from '../../gui/thumbs.js';
import { THUMB_IDLE_MS } from '../../gui/limits.js';

const base = { changed: true, unsent: false, version: 7, thumbVersion: 5, role: 'editor', phone: false };

test('rule: an Editor who changed the board, the Board version moved', () => {
  assert.equal(shouldDrawThumb(base), true);
  for (const role of ['owner', 'group_manager', 'admin']) assert.equal(shouldDrawThumb({ ...base, role }), true, role);
  assert.equal(shouldDrawThumb({ ...base, thumbVersion: null }), true, 'no picture yet');
});

test('rule: nothing changed here, nothing drawn', () => {
  assert.equal(shouldDrawThumb({ ...base, changed: false }), false, 'only looked');
  assert.equal(shouldDrawThumb({ ...base, changed: false, unsent: true }), false);
});

test('rule: skipped when the Board version has not moved past the picture', () => {
  assert.equal(shouldDrawThumb({ ...base, version: 5 }), false, 'same version');
  assert.equal(shouldDrawThumb({ ...base, version: 4 }), false, 'older');
  assert.equal(shouldDrawThumb({ ...base, version: null }), false, 'not loaded');
  assert.equal(shouldDrawThumb({ ...base, version: 5, unsent: true }), true, 'unsent changes count as moved');
});

test('rule: never a Viewer, never a phone', () => {
  assert.equal(shouldDrawThumb({ ...base, role: 'viewer' }), false);
  assert.equal(shouldDrawThumb({ ...base, role: null }), false);
  assert.equal(shouldDrawThumb({ ...base, phone: true }), false);
  assert.equal(shouldDrawThumb({ ...base, phone: true, unsent: true }), false);
});

// A keeper with a hand-driven clock and a recording draw.
function rig({ role = 'editor', phone = false, thumbVersion = null, reply } = {}) {
  const timers = new Map();
  let next = 1;
  const s = { version: 3, unsent: false, role, draws: [] };
  const keeper = makeThumbKeeper({
    role: () => s.role, phone, thumbVersion,
    version: () => s.version, unsent: () => s.unsent,
    draw: async (v) => { s.draws.push(v); return reply ? reply(v) : { saved: true, thumb_version: v }; },
    setTimer: (fn, ms) => { const id = next++; timers.set(id, { fn, ms }); return id; },
    clearTimer: (id) => timers.delete(id),
  });
  const fire = async () => {
    const all = [...timers.entries()];
    timers.clear();
    for (const [, t] of all) t.fn();
    await new Promise((r) => setImmediate(r));
  };
  return { s, keeper, timers, fire };
}

test('keeper: leaving after a change draws once, at the pulled version', async () => {
  const { s, keeper } = rig();
  keeper.sent(2);
  await keeper.now();
  assert.deepEqual(s.draws, [3]);
  await keeper.now();
  assert.deepEqual(s.draws, [3], 'nothing changed since: no second picture');
});

test('keeper: only looking draws nothing', async () => {
  const { s, keeper, timers } = rig();
  keeper.sent(0); // a sync call whose changes were all refused
  assert.equal(timers.size, 0);
  assert.equal(await keeper.now(), null);
  assert.deepEqual(s.draws, []);
});

test('keeper: 2 minutes idle after the last change draws', async () => {
  const { s, keeper, timers, fire } = rig();
  keeper.sent();
  keeper.sent();
  assert.equal(timers.size, 1, 'each change restarts the one timer');
  assert.equal([...timers.values()][0].ms, THUMB_IDLE_MS);
  assert.equal(THUMB_IDLE_MS, 120000);
  await fire();
  assert.deepEqual(s.draws, [3]);
});

test('keeper: a new change after a picture draws again once the version moves', async () => {
  const { s, keeper } = rig();
  keeper.sent();
  await keeper.now();
  keeper.sent();
  await keeper.now();
  assert.deepEqual(s.draws, [3], 'the version did not move');
  s.version = 4;
  keeper.sent();
  await keeper.now();
  assert.deepEqual(s.draws, [3, 4]);
});

test('keeper: with the picture from get_board up to date, no redraw until changes are unsent or the version moves', async () => {
  const { s, keeper } = rig({ thumbVersion: 3 });
  keeper.sent();
  await keeper.now();
  assert.deepEqual(s.draws, []);
  s.unsent = true; // leaving with changes still to send
  keeper.sent();
  await keeper.now();
  assert.deepEqual(s.draws, [3]);
});

test('keeper: a newer picture saved elsewhere is remembered', async () => {
  const { s, keeper } = rig({ reply: () => ({ saved: false, thumb_version: 9 }) });
  keeper.sent();
  await keeper.now();
  s.version = 8;
  keeper.sent();
  await keeper.now();
  assert.deepEqual(s.draws, [3], 'version 8 is older than the stored 9');
});

test('keeper: a failed draw is tried again later', async () => {
  let fail = true;
  const { s, keeper } = rig({ reply: (v) => { if (fail) throw new Error('offline'); return { saved: true, thumb_version: v }; } });
  keeper.sent();
  await keeper.now();
  fail = false;
  await keeper.now();
  assert.deepEqual(s.draws, [3, 3]);
});

test('keeper: a Viewer and a phone never draw', async () => {
  for (const opts of [{ role: 'viewer' }, { phone: true }]) {
    const { s, keeper, fire } = rig(opts);
    keeper.sent();
    await fire();
    await keeper.now();
    assert.deepEqual(s.draws, [], JSON.stringify(opts));
  }
});

test('keeper: stop clears the idle timer', () => {
  const { keeper, timers } = rig();
  keeper.sent();
  keeper.stop();
  assert.equal(timers.size, 0);
  keeper.sent();
  assert.equal(timers.size, 0, 'no timer after stop');
});

test('cache: a picture drawn here wins over an older one fetched later', () => {
  const cache = makeThumbCache();
  assert.equal(cache.put('A', 6, 'new'), 'new');
  assert.equal(cache.put('A', 4, 'old'), 'new', 'the older one is not kept');
  assert.deepEqual(cache.latest('A'), { version: 6, url: 'new' });
  cache.drop('A');
  assert.equal(cache.latest('A'), null);
});

test('list: thumb_version raised to the picture drawn after the list was read', () => {
  const cache = makeThumbCache();
  cache.put('A', 6, 'new');
  const boards = [{ id: 'A', thumb_version: 4 }, { id: 'B', thumb_version: 2 }, { id: 'C', thumb_version: null }];
  const out = withFreshThumbs(boards, cache);
  assert.deepEqual(out.map((b) => b.thumb_version), [6, 2, null]);
  assert.equal(out[1], boards[1], 'unchanged boards are not copied');
  cache.put('C', 1, 'c');
  assert.equal(withFreshThumbs(boards, cache)[2].thumb_version, 1, 'a board with no picture before');
});
