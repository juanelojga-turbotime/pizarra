import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApi, fromThrown, statusOf, ApiError, TIMEOUT_MS } from '../../gui/api.js';

const quiet = { info() {}, error() {} };
const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

function fakeTrick(reply) {
  const calls = [];
  const answer = (kind) => (name, input) => {
    calls.push({ kind, name, input });
    return typeof reply === 'function' ? reply(name, input) : reply;
  };
  return { calls, query: answer('query'), sendEvent: answer('event') };
}

test('a good reply comes back as is', async () => {
  const trick = fakeTrick(Promise.resolve({ ok: true, role: 'owner' }));
  const api = makeApi(trick, { log: quiet });
  assert.deepEqual(await api.probe(), { ok: true, role: 'owner' });
  await api.probeEcho('hola');
  assert.deepEqual(trick.calls.map((c) => [c.kind, c.name]), [['query', 'probe'], ['event', 'probe_echo']]);
  assert.deepEqual(trick.calls[1].input, { text: 'hola' });
});

test('a handler error keeps its code and detail', async () => {
  const api = makeApi(fakeTrick(Promise.resolve({ ok: false, error: 'admin_only', detail: 'Only the admin.' })), { log: quiet });
  await assert.rejects(api.overview(), (e) => e instanceof ApiError && e.code === 'admin_only' && e.detail === 'Only the admin.' && e.http === 200);
});

test('HTTP statuses map to the table of frontend section 5', () => {
  const cases = [[410, 'share_ended'], [401, 'no_session'], [413, 'too_large'], [400, 'bad_request'], [404, 'bad_request'],
    [500, 'server_error'], [502, 'server_error'], [504, 'offline']];
  for (const [status, code] of cases) assert.equal(fromThrown(httpError(status)).code, code, String(status));
  assert.equal(fromThrown(new TypeError('Failed to fetch')).code, 'offline');
  assert.equal(fromThrown(new Error('Unauthorized')).code, 'server_error', 'no status and no network failure');
});

test('the status is found where the SDK may put it', () => {
  assert.equal(statusOf({ status: 413 }), 413);
  assert.equal(statusOf({ statusCode: 410 }), 410);
  assert.equal(statusOf({ response: { status: 500 } }), 500);
  assert.equal(statusOf(new Error('Request failed with status 504')), 504);
  assert.equal(statusOf(new Error('nope')), null);
});

test('a thrown SDK error becomes an ApiError', async () => {
  const api = makeApi(fakeTrick(() => Promise.reject(httpError(413))), { log: quiet });
  await assert.rejects(api.probeEcho('x'), (e) => e.code === 'too_large' && e.http === 413);
});

test('no answer in 35 seconds is offline', async () => {
  let fire;
  const cleared = [];
  const api = makeApi(fakeTrick(new Promise(() => {})), {
    log: quiet,
    setTimer: (fn, ms) => { assert.equal(ms, TIMEOUT_MS); fire = fn; return 7; },
    clearTimer: (id) => cleared.push(id),
  });
  const pending = api.probe();
  fire();
  await assert.rejects(pending, (e) => e.code === 'offline');
  assert.deepEqual(cleared, [7]);
});

test('without the SDK every call is offline', async () => {
  await assert.rejects(makeApi(null, { log: quiet }).probe(), (e) => e.code === 'offline');
});

test('board, member and People calls send what the manifest declares', async () => {
  const trick = fakeTrick(Promise.resolve({ ok: true }));
  const api = makeApi(trick, { log: quiet });
  await api.listBoards();
  await api.getBoard('AAAAAAAAAAAAAAAA');
  await api.getBoard('AAAAAAAAAAAAAAAA', 'cursor0000000000');
  await api.listMembers('AAAAAAAAAAAAAAAA');
  await api.listShareCandidates('AAAAAAAAAAAAAAAA');
  await api.createBoard('Retro');
  await api.renameBoard('AAAAAAAAAAAAAAAA', 'New');
  await api.setAdminName('Juan');
  await api.setMyName('Ana');
  await api.setMember('AAAAAAAAAAAAAAAA', 'PanaAnaAAAAAAAAA', 'editor');
  await api.removeMember('AAAAAAAAAAAAAAAA', 'PanaAnaAAAAAAAAA');
  await api.setBoardGroup('AAAAAAAAAAAAAAAA', 'GGGGGGGGGGGGGGGG', 'editor');
  await api.setBoardGroup('AAAAAAAAAAAAAAAA', '');
  await api.listPeople();
  await api.readCircle();
  await api.addPerson('cy@example.com', 'Cy');
  await api.setPerson('PanaCyAAAAAAAAAA', 'Cy');
  await api.removePerson('PanaCyAAAAAAAAAA');
  assert.deepEqual(trick.calls.map((c) => [c.kind, c.name, c.input]), [
    ['query', 'list_boards', {}],
    ['query', 'get_board', { board_id: 'AAAAAAAAAAAAAAAA', cursor: '' }],
    ['query', 'get_board', { board_id: 'AAAAAAAAAAAAAAAA', cursor: 'cursor0000000000' }],
    ['query', 'list_members', { board_id: 'AAAAAAAAAAAAAAAA' }],
    ['query', 'list_share_candidates', { board_id: 'AAAAAAAAAAAAAAAA' }],
    ['event', 'create_board', { name: 'Retro', group_id: '' }],
    ['event', 'rename_board', { board_id: 'AAAAAAAAAAAAAAAA', name: 'New' }],
    ['event', 'set_admin_name', { display_name: 'Juan' }],
    ['event', 'set_my_name', { display_name: 'Ana' }],
    ['event', 'set_member', { board_id: 'AAAAAAAAAAAAAAAA', person_id: 'PanaAnaAAAAAAAAA', role: 'editor' }],
    ['event', 'remove_member', { board_id: 'AAAAAAAAAAAAAAAA', person_id: 'PanaAnaAAAAAAAAA' }],
    ['event', 'set_board_group', { board_id: 'AAAAAAAAAAAAAAAA', group_id: 'GGGGGGGGGGGGGGGG', group_role: 'editor' }],
    ['event', 'set_board_group', { board_id: 'AAAAAAAAAAAAAAAA', group_id: '', group_role: '' }],
    ['query', 'list_people', {}],
    ['query', 'read_circle', {}],
    ['event', 'add_person', { email: 'cy@example.com', display_name: 'Cy' }],
    ['event', 'set_person', { person_id: 'PanaCyAAAAAAAAAA', display_name: 'Cy', manager: false }],
    ['event', 'remove_person', { person_id: 'PanaCyAAAAAAAAAA' }],
  ]);
  for (const c of trick.calls.filter((c) => c.kind === 'query')) {
    for (const v of Object.values(c.input)) assert.equal(typeof v, 'string', 'query parameters are strings');
  }
});

test('every manifest call has a wrapper', async () => {
  const { readFileSync } = await import('node:fs');
  const manifest = JSON.parse(readFileSync(new URL('../../manifest.json', import.meta.url), 'utf8'));
  const seen = new Set();
  const trick = { query: (n) => { seen.add(n); return Promise.resolve({ ok: true }); }, sendEvent: (n) => { seen.add(n); return Promise.resolve({ ok: true }); } };
  const api = makeApi(trick, { log: quiet });
  for (const fn of Object.values(api)) await fn('AAAAAAAAAAAAAAAA', 'x', 'y', 'editor');
  // Removed in 0.16.0 (step 17): the back end answers them `unknown_call`, and
  // this GUI has no wrapper for them, whether or not the manifest still lists them.
  const removed = new Set(['set_owner', 'set_group_manager', 'request_access', 'dismiss_access_request',
    'request_manager', 'dismiss_manager_request']);
  // New in 0.16.0; the back end adds it to the manifest in the same step.
  const added = new Set(['set_board_group']);
  const declared = [...Object.keys(manifest.queries), ...Object.keys(manifest.events)].filter((n) => !removed.has(n));
  for (const name of declared) assert.ok(seen.has(name), `no wrapper for ${name}`);
  for (const name of seen) assert.ok(declared.includes(name) || added.has(name), `${name} is not in the manifest`);
  for (const name of removed) assert.ok(!seen.has(name), `${name} was removed in 0.16.0`);
});
