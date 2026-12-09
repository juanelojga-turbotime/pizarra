// The sync loop with a fake clock and a fake API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeStore } from '../../gui/store.js';
import { makeSync } from '../../gui/sync.js';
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
  const seen = { status: [], refused: [], leave: null, errors: [], reload: 0, sent: [] };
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
    onSent: (n) => seen.sent.push(n),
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
  assert.deepEqual(seen.sent, [0], 'nothing of it landed: the thumbnail is not out of date (issue #118)');
});

test('onSent counts the changes a sync call landed, never a pull (issue #118)', async () => {
  const { clock, store, api, sync, seen } = setup();
  sync.start();
  await clock.advance(0);
  assert.deepEqual(seen.sent, [], 'a pull sends nothing');
  store.apply([{ op: 'create', el: el('a') }, { op: 'create', el: el('b') }]);
  api.refuse = ['b'];
  sync.kick();
  await clock.advance(BATCH_MS);
  assert.deepEqual(seen.sent, [1]);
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
