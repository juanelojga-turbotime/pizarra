// Step 9: the board list card's menu, the Trash button, Trash's days left and
// the board menu (whiteboard-frontend.md, section 15).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { makeApi } from '../../gui/api.js';
import { cardMenuItems, copyName, showsTrash } from '../../gui/ui/list.js';
import { daysLeftText } from '../../gui/ui/trash.js';
import { boardMenuItems } from '../../gui/ui/menu.js';

const t = makeT('en');
const values = (items) => items.filter((i) => i.value).map((i) => i.value);

const DESIGN = { id: 'D'.repeat(16), name: 'Design', manager: false };

test('card menu: rename, duplicate and delete for the owner and the admin only', () => {
  const member = { isAdmin: false, groups: [DESIGN] };
  assert.deepEqual(values(cardMenuItems(t, { role: 'owner' }, member)), ['rename', 'duplicate', 'refreshThumb', 'delete']);
  assert.deepEqual(values(cardMenuItems(t, { role: 'admin' }, { isAdmin: true, groups: [] })),
    ['rename', 'duplicate', 'refreshThumb', 'delete']);
  assert.deepEqual(values(cardMenuItems(t, { role: 'editor' }, member)), []);
  assert.deepEqual(values(cardMenuItems(t, { role: 'viewer' }, member)), []);
  assert.ok(cardMenuItems(t, { role: 'owner' }, member).find((i) => i.value === 'delete').destructive);
});

test('card menu and board menu: a Group manager gets the owner\'s items (issue #76)', () => {
  const inGroup = { isAdmin: false, groups: [{ ...DESIGN, manager: true }] };
  assert.deepEqual(values(cardMenuItems(t, { role: 'group_manager' }, inGroup)), ['rename', 'duplicate', 'refreshThumb', 'delete']);
  assert.deepEqual(values(boardMenuItems(t, 'group_manager')), values(boardMenuItems(t, 'owner')));
});

test('card menu: an owner in no Group any more cannot duplicate', () => {
  assert.deepEqual(values(cardMenuItems(t, { role: 'owner' }, { isAdmin: false, groups: [] })),
    ['rename', 'refreshThumb', 'delete']);
});

test('Trash shows for the admin, Group managers, and anyone with a board in Trash', () => {
  assert.equal(showsTrash({ is_admin: true, groups: [], in_trash: 0 }), true);
  assert.equal(showsTrash({ is_admin: false, groups: [{ ...DESIGN, manager: true }], in_trash: 0 }), true);
  assert.equal(showsTrash({ is_admin: false, groups: [DESIGN], in_trash: 0 }), false);
  assert.equal(showsTrash({ is_admin: false, groups: [], in_trash: 1 }), true);
  assert.equal(showsTrash({ is_admin: false, groups: [], in_trash: 0 }), false);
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
    ['event', 'duplicate_board', { board_id: 'B'.repeat(16), name: 'Copy', group_id: '' }],
    ['event', 'delete_board', { board_id: 'B'.repeat(16) }],
    ['event', 'restore_board', { board_id: 'B'.repeat(16) }],
    ['query', 'list_trash', {}],
  ]);
});
