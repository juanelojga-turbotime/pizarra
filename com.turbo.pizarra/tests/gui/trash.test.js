// Step 9: the board list card's menu, the Trash button, Trash's days left and
// the board menu (whiteboard-frontend.md, section 15).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { makeApi } from '../../gui/api.js';
import { cardMenuItems, copyName, listActions } from '../../gui/ui/list.js';
import { daysLeftText } from '../../gui/ui/trash.js';
import { boardMenuItems } from '../../gui/ui/menu.js';

const t = makeT('en');
const values = (items) => items.filter((i) => i.value).map((i) => i.value);

test('card menu: rename, duplicate, Who has access and delete for the Owner, Admins and the Host only', () => {
  for (const role of ['owner', 'admin', 'host']) {
    assert.deepEqual(values(cardMenuItems(t, { role })), ['rename', 'duplicate', 'access', 'refreshThumb', 'delete'], role);
  }
  assert.deepEqual(values(cardMenuItems(t, { role: 'editor' })), []);
  assert.deepEqual(values(cardMenuItems(t, { role: 'viewer' })), []);
  assert.ok(cardMenuItems(t, { role: 'owner' }).find((i) => i.value === 'delete').destructive);
});

test('board menu: Admins and the Host get the Owner\'s items (step 17)', () => {
  assert.deepEqual(values(boardMenuItems(t, 'admin')), values(boardMenuItems(t, 'owner')));
  assert.deepEqual(values(boardMenuItems(t, 'host')), values(boardMenuItems(t, 'owner')));
});

test('Trash is in the More menu for everyone on a computer (step 17)', () => {
  assert.equal(listActions({ is_host: false, is_admin: false, in_trash: 0 }).trash, true);
  assert.equal(listActions({ is_host: true, is_admin: true, in_trash: 0 }).trash, true);
  assert.equal(listActions({ is_host: false, is_admin: false, in_trash: 2 }, { phone: true }).trash, false);
});

test('a copy name keeps its suffix within MAX_NAME', () => {
  assert.equal(copyName(t, 'Retro'), 'Retro (copy)');
  const long = copyName(t, 'x'.repeat(100));
  assert.equal([...long].length, 100);
  assert.ok(long.endsWith(' (copy)'));
  const es = copyName(makeT('es'), '😀'.repeat(100));
  assert.equal([...es].length, 100);
  assert.ok(es.endsWith(')'));
});

test('days left in both languages', () => {
  assert.equal(daysLeftText(t, 15), '15 days left');
  assert.equal(daysLeftText(t, 1), '1 day left');
  assert.equal(daysLeftText(t, 0), 'Goes for good soon');
  assert.equal(daysLeftText(makeT('es'), 12), 'Quedan 12 días');
});

test('board menu per role; export waits for step 12', () => {
  assert.deepEqual(values(boardMenuItems(t, 'owner')), ['list', 'rename', 'export', 'members']);
  assert.deepEqual(values(boardMenuItems(t, 'admin')), ['list', 'rename', 'export', 'members']);
  assert.deepEqual(values(boardMenuItems(t, 'editor')), ['list', 'export', 'members']);
  assert.deepEqual(values(boardMenuItems(t, 'viewer')), ['list', 'members']);
  assert.equal(boardMenuItems(t, 'owner').find((i) => i.value === 'export').disabled, true);
  assert.equal(boardMenuItems(t, 'owner', { exportReady: true }).find((i) => i.value === 'export').disabled, undefined);
});

test('the Trash calls go out with their kinds and fields', async () => {
  const calls = [];
  const answer = (kind) => (name, input) => { calls.push([kind, name, input]); return Promise.resolve({ ok: true }); };
  const api = makeApi({ query: answer('query'), sendEvent: answer('event') }, { log: { info() {}, error() {} } });
  await api.duplicateBoard('B'.repeat(16), 'Copy');
  await api.deleteBoard('B'.repeat(16));
  await api.restoreBoard('B'.repeat(16));
  await api.listTrash();
  assert.deepEqual(calls, [
    ['event', 'duplicate_board', { board_id: 'B'.repeat(16), name: 'Copy' }],
    ['event', 'delete_board', { board_id: 'B'.repeat(16) }],
    ['event', 'restore_board', { board_id: 'B'.repeat(16) }],
    ['query', 'list_trash', {}],
  ]);
});
