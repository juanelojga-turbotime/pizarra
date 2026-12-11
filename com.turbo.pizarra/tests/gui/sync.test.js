// The sync loop with a fake clock and a fake API.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeStore } from '../../gui/store.js';
import { makeSync } from '../../gui/sync.js';
import { SpatialGrid } from '../../gui/canvas/grid.js';
import { makePlacing } from '../../gui/canvas/placing.js';
import { ApiError } from '../../gui/api.js';
import { BATCH_MS, PULL_MS, PULL_HIDDEN_MS, BACKOFF_MS, MAX_FIELD_BYTES } from '../../gui/limits.js';

function fakeClock() {
  let t = 0;
  let timers = [];
  let next = 1;
  return {
    now: () => t,
    setTimer(fn, ms) { const id = next++; timers.push({ id, at: t + ms, fn }); return id; },
    clearTimer(id) { timers = timers.filter((x) => x.id !== id); },
    pendingDelays: () => timers.map((x) => x.at - t),
    async advance(ms) {
      const end = t + ms;
      for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const due = timers[0];
        if (!due || due.at > end) break;
        timers.shift();
        t = due.at;
        due.fn(); // not awaited: a call may hang on purpose
        for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
      }
      t = end;
    },
  };
}

const el = (id, extra = {}) => ({ id, type: 'sticky', x: 0, y: 0, w: 200, h: 200, z: 'a0', locked: false,
  color: 'yellow', wide: false, text: { s: '', marks: [] }, show_author: true, ...extra });

function fakeApi(version = 0) {
  const calls = [];
  const api = {
    v: version,
    fail: null,
    refuse: [],
    async pull(board, since, presence) {
      calls.push({ name: 'pull', since, presence });
      if (api.fail) throw api.fail;
      return { ok: true, version: api.v, role: 'editor', changes: [], presence: [], reload: false };
    },
    async sync(board, since, changes, presence) {
      const list = JSON.parse(changes);
      // The host counts the field as it arrives: the JSON string, escaped again.
      calls.push({ name: 'sync', since, changes: list, bytes: Buffer.byteLength(JSON.stringify(changes)), presence });
      if (api.fail) throw api.fail;
      api.v += 1;
      const accepted = list.filter((c) => !api.refuse.includes(c.op === 'create' ? c.el.id : c.id));
      return { ok: true, version: api.v, role: 'editor', reload: false, presence: [], ids: {},
        changes: accepted.filter((c) => c.op === 'create').map((c) => ({ ...c.el, version: api.v, deleted: false })),
        refused: api.refuse.map((id) => ({ id, code: 'held' })) };
    },
  };
  return { api, calls };
}

function setup(opts = {}) {
  const clock = fakeClock();
  const store = makeStore();
  const { api, calls } = fakeApi();
  const seen = { status: [], refused: [], leave: null, errors: [], reload: 0 };
  const sync = makeSync({
    api, store, boardId: 'B', since: 0,
    setTimer: clock.setTimer, clearTimer: clock.clearTimer, now: clock.now,
    holding: () => opts.holding ?? ['h1'],
    hidden: () => !!opts.hidden,
    onStatus: (s) => seen.status.push(s),
    onRefused: (r) => seen.refused.push(...r),
    onLeave: (e) => { seen.leave = e; },
    onError: (e) => seen.errors.push(e),
    onReload: () => { seen.reload += 1; },
  });
  return { clock, store, api, calls, sync, seen };
}

test('idle pulls every second, every four seconds when hidden, with presence', async () => {
  const { clock, calls, sync } = setup();
  sync.start();
  await clock.advance(0);
  await clock.advance(PULL_MS * 3);
  assert.equal(calls.filter((c) => c.name === 'pull').length, 4);
  assert.deepEqual(calls[0].presence, { holding: ['h1'], via: '', note: '' });
  const hidden = setup({ hidden: true, holding: [] });
  hidden.sync.start();
  await hidden.clock.advance(PULL_HIDDEN_MS * 2);
  assert.equal(hidden.calls.length, 3);
});

test('a hidden tab that holds something still pulls every second, so its hold stays fresh', async () => {
  const { clock, calls, sync } = setup({ hidden: true });
  sync.start();
  await clock.advance(PULL_MS * 3);
  assert.equal(calls.length, 4);
});

test('an internal error is not sent again forever: the batch is dropped', async () => {
  const { clock, store, api, calls, sync, seen } = setup();
  sync.start();
  await clock.advance(0);
  api.fail = new ApiError('internal', 'boom', 200);
  store.apply([{ op: 'create', el: el('a') }]);
  sync.kick();
  await clock.advance(BATCH_MS);
  assert.equal(store.busy(), false);
  assert.equal(seen.errors[0].code, 'internal');
  api.fail = null;
  await clock.advance(PULL_MS * 2);
  assert.equal(calls.filter((c) => c.name === 'sync').length, 1);
});

test('flush sends every unsent change, in as many calls as needed', async () => {
  const { clock, store, calls, sync } = setup();
  sync.start();
  await clock.advance(0);
  const text = { s: '"'.repeat(5000), marks: [] };
  for (let i = 0; i < 40; i++) store.apply([{ op: 'create', el: el(`f${String(i).padStart(18, '0')}`, { text }) }]);
  sync.flush();
  await clock.advance(0);
  const syncs = calls.filter((c) => c.name === 'sync');
  assert.ok(syncs.length >= 2);
  for (const s of syncs) assert.ok(s.bytes < MAX_FIELD_BYTES, `${s.bytes}`);
  assert.equal(syncs.reduce((n, s) => n + s.changes.length, 0), 40);
  assert.equal(store.hasPending(), false);
});

test('changes are batched after 50 ms into one sync, then the version moves', async () => {
  const { clock, store, calls, sync } = setup();
  sync.start();
  await clock.advance(0);
  store.apply([{ op: 'create', el: el('a') }]);
  sync.kick();
  store.apply([{ op: 'create', el: el('b') }]);
  sync.kick();
  await clock.advance(BATCH_MS);
  const syncs = calls.filter((c) => c.name === 'sync');
  assert.equal(syncs.length, 1);
  assert.equal(syncs[0].changes.length, 2);
  assert.equal(sync.version, 1);
  assert.equal(store.busy(), false);
  assert.equal(store.get('a').version, 1);
});

test('one request at a time', async () => {
  const { clock, store, api, calls, sync } = setup();
  let release;
  api.pull = () => new Promise((r) => { release = r; calls.push({ name: 'pull' }); });
  sync.start();
  await clock.advance(0);
  store.apply([{ op: 'create', el: el('a') }]);
  sync.kick();
  sync.hint();
  await clock.advance(BATCH_MS * 4);
  assert.equal(calls.length, 1, 'nothing else while the pull is in flight');
  release({ ok: true, version: 0, role: 'editor', changes: [], presence: [], reload: false });
  await clock.advance(BATCH_MS + 1);
  assert.equal(calls.filter((c) => c.name === 'sync').length, 1);
});

test('offline: the batch is kept and sent again with back-off', async () => {
  const { clock, store, api, calls, sync, seen } = setup();
  sync.start();
  await clock.advance(0);
  api.fail = new ApiError('offline', 'down', null);
  store.apply([{ op: 'create', el: el('a') }]);
  sync.kick();
  await clock.advance(BATCH_MS);
  assert.deepEqual(seen.status, ['offline']);
  assert.ok(store.has('a'), 'the change stays on screen');
  const before = calls.length;
  await clock.advance(BACKOFF_MS[0] - 1);
  assert.equal(calls.length, before);
  await clock.advance(1);
  assert.equal(calls.length, before + 1);
  await clock.advance(BACKOFF_MS[1]);
  assert.equal(calls.length, before + 2);
  api.fail = null;
  await clock.advance(BACKOFF_MS[2]);
  assert.deepEqual(seen.status, ['offline', 'ok']);
  const last = calls.at(-1);
  assert.equal(last.name, 'sync');
  assert.equal(last.changes[0].el.id, 'a');
  assert.equal(store.busy(), false);
});

test('refused changes fall back and are reported', async () => {
  const { clock, store, api, sync, seen } = setup();
  sync.start();
  await clock.advance(0);
  store.merge([{ ...el('a', { x: 1 }), version: 0, deleted: false }]);
  api.refuse = ['a'];
  store.apply([{ op: 'set', id: 'a', fields: { x: 50 } }]);
  sync.kick();
  await clock.advance(BATCH_MS);
  assert.equal(store.get('a').x, 1);
  assert.deepEqual(seen.refused, [{ id: 'a', code: 'held' }]);
});

test('a whole call refused drops the batch; leave codes stop the loop', async () => {
  const { clock, store, api, sync, seen } = setup();
  sync.start();
  await clock.advance(0);
  api.fail = new ApiError('limit_reached', 'full', 200);
  store.apply([{ op: 'create', el: el('a') }]);
  sync.kick();
  await clock.advance(BATCH_MS);
  assert.equal(store.has('a'), false);
  assert.equal(seen.errors[0].code, 'limit_reached');
  api.fail = new ApiError('not_member', 'gone', 200);
  await clock.advance(PULL_MS);
  assert.equal(seen.leave.code, 'not_member');
});

test('big batches are split under the field cap', async () => {
  const { clock, store, calls, sync } = setup();
  sync.start();
  await clock.advance(0);
  // Quotes double when the field is escaped: the split must count that.
  const text = { s: '"a\n'.repeat(1500), marks: [] };
  for (let i = 0; i < 40; i++) store.apply([{ op: 'create', el: el(`e${String(i).padStart(18, '0')}`, { text }) }]);
  sync.kick();
  await clock.advance(BATCH_MS * 10);
  const syncs = calls.filter((c) => c.name === 'sync');
  assert.ok(syncs.length >= 2);
  for (const s of syncs) assert.ok(s.bytes < MAX_FIELD_BYTES, `${s.bytes}`);
  assert.equal(syncs.reduce((n, s) => n + s.changes.length, 0), 40);
});

test('reload pauses the loop until resume', async () => {
  const { clock, api, calls, sync, seen } = setup();
  api.pull = async () => { calls.push({ name: 'pull' }); return { ok: true, version: 9, reload: true, role: 'editor', changes: [], presence: [] }; };
  sync.start();
  await clock.advance(PULL_MS * 3);
  assert.equal(seen.reload, 1);
  assert.equal(calls.length, 1);
  sync.resume(9);
  await clock.advance(0);
  assert.equal(calls.length, 2);
  assert.equal(sync.version, 9);
});

// ---- a Pana's batch still being revealed (issue #178, part A) ----

const arrowEl = (id, from, to, extra = {}) => ({ id, type: 'arrow', z: 'a5', locked: false,
  from_id: from, to_id: to, from_anchor: null, to_anchor: null, from_point: null, to_point: null,
  style: 'straight', label: { s: '', marks: [] }, ...extra });

// The board's wiring: the store, the spatial index, and a staggered reveal of
// the Elements a reply brings, as board.js does.
function boardSetup(replies) {
  const t = setup();
  const grid = new SpatialGrid();
  const revealing = new Map(); // id -> clock time it appears
  const shown = (e) => (e && revealing.has(e.id) && t.clock.now() < revealing.get(e.id) ? null : e);
  const placing = makePlacing({ grid, get: t.store.get, shown, layout: null, tokens: {} });
  t.store.onChange((ids) => placing.update(ids));
  t.api.pull = async (board, since) => {
    t.calls.push({ name: 'pull', since });
    const reply = replies.shift() || { version: t.api.v, changes: [] };
    t.api.v = reply.version;
    return { ok: true, role: 'editor', presence: [], reload: false, ...reply };
  };
  return { ...t, grid, revealing, shown, placing };
}

const fromPana = (e, version) => ({ ...e, version, deleted: false, updated_by: 'me', via: 'pana' });

test('a later change during a reveal reaches the store and the index, with no error', async () => {
  const batch = [el('a'), el('b', { x: 400 }), el('c', { x: 800 }), arrowEl('ab', 'a', 'b'), arrowEl('bc', 'b', 'c')]
    .map((e) => fromPana(e, 5));
  const later = [fromPana(el('b', { x: 400, text: { s: 'Hello', marks: [] } }), 6)];
  const b = boardSetup([{ version: 5, changes: batch }, { version: 6, changes: later }]);
  // The batch shows one by one, five seconds apart: the second reply comes first.
  let first = true;
  b.sync = makeSync({
    api: b.api, store: b.store, boardId: 'B', since: 0,
    setTimer: b.clock.setTimer, clearTimer: b.clock.clearTimer, now: b.clock.now,
    onError: (e) => b.seen.errors.push(e),
    onReply: (reply) => {
      if (!first) return;
      first = false;
      reply.changes.forEach((c, i) => b.revealing.set(c.id, b.clock.now() + 5000 * (i + 1)));
    },
  });
  b.sync.start();
  await b.clock.advance(0);
  assert.equal(b.sync.version, 5);
  await b.clock.advance(PULL_MS);
  assert.deepEqual(b.calls.map((c) => c.since), [0, 5]);
  assert.deepEqual(b.seen.errors, []);
  assert.equal(b.sync.version, 6);
  for (const id of ['a', 'b', 'c', 'ab', 'bc']) {
    assert.ok(b.store.get(id), `${id} in the store`);
    assert.ok(b.grid.boxes.get(id), `${id} in the index`);
  }
  assert.equal(b.store.get('b').text.s, 'Hello');
  // In the index, but not drawn until its turn.
  assert.equal(b.shown(b.store.get('bc')), null);
  await b.clock.advance(30000);
  for (const id of ['a', 'b', 'c', 'ab', 'bc']) assert.ok(b.shown(b.store.get(id)), `${id} drawn`);
});

test('the Board version does not move past a reply whose merge failed: it is pulled again', async () => {
  const b = boardSetup([
    { version: 3, changes: [fromPana(el('a'), 3)] },
    { version: 3, changes: [fromPana(el('a'), 3)] },
  ]);
  let fail = true;
  b.store.onChange(() => { if (fail) { fail = false; throw new Error('a drawing bug'); } });
  const logged = [];
  const log = console.error;
  console.error = (e) => logged.push(e);
  after(() => { console.error = log; });
  b.sync.start();
  await b.clock.advance(0);
  assert.equal(b.sync.version, 0);
  assert.deepEqual(b.seen.errors, []);
  await b.clock.advance(BACKOFF_MS[0]);
  assert.deepEqual(b.calls.map((c) => c.since), [0, 0]);
  assert.equal(b.sync.version, 3);
  assert.ok(b.grid.boxes.get('a'));
  assert.equal(logged.length, 1);
});

test('a merge that keeps failing shows "retrying", backs off, and a merge that works shows ok again', async () => {
  const reply = () => ({ version: 3, changes: [fromPana(el('a'), 3)] });
  const b = boardSetup([reply(), reply(), reply(), reply()]);
  let faults = 3;
  b.store.onChange(() => { if (faults > 0) { faults -= 1; throw new Error('a drawing bug'); } });
  const log = console.error;
  console.error = () => {};
  after(() => { console.error = log; });
  b.sync.start();
  await b.clock.advance(0);
  await b.clock.advance(BACKOFF_MS[0]);
  assert.deepEqual(b.seen.status, [], 'two faults: no status yet');
  // The waits grow with the faults in a row.
  await b.clock.advance(BACKOFF_MS[1] - 1);
  assert.equal(b.calls.length, 2);
  await b.clock.advance(1);
  assert.equal(b.calls.length, 3);
  assert.deepEqual(b.seen.status, ['retrying']);
  assert.equal(b.sync.version, 0);
  await b.clock.advance(BACKOFF_MS[2]);
  assert.equal(b.calls.length, 4);
  assert.deepEqual(b.seen.status, ['retrying', 'ok']);
  assert.equal(b.sync.version, 3);
});
