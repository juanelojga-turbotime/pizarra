// Groups 5/6 (issue #78): the board list by Group, the New board Group picker
// and the members panel's Group-manager rows, for a Group manager, a Group
// member and a person in no Group (whiteboard-frontend.md, section 15).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { makeApi } from '../../gui/api.js';
import { cardMenuItems, copyGroup, groupBoards, listActions, managesAGroup } from '../../gui/ui/list.js';
import { forgetGroup, presetGroup } from '../../gui/ui/newboard.js';
import { candidates } from '../../gui/ui/members.js';

const t = makeT('en');
const es = makeT('es');
const values = (items) => items.filter((i) => i.value).map((i) => i.value);

const DESIGN = 'D'.repeat(16);
const OPS = 'O'.repeat(16);
const board = (id, group, role = 'editor') => ({
  id: id.repeat(16), name: id, role, updated_at: 1, group_id: group,
  group_name: { [DESIGN]: 'design', [OPS]: 'Ops' }[group] || null,
});

// list_boards as each of the three sees it.
const mia = { is_admin: false, in_trash: 0, my_id: 'M'.repeat(16), // manages Design, member of Ops
  groups: [{ id: DESIGN, name: 'design', manager: true }, { id: OPS, name: 'Ops', manager: false }] };
const ana = { is_admin: false, in_trash: 0, my_id: 'A'.repeat(16), // a member of Design only
  groups: [{ id: DESIGN, name: 'design', manager: false }] };
const eve = { is_admin: false, in_trash: 0, my_id: 'E'.repeat(16), groups: [] }; // in no Group
const admin = { is_admin: true, in_trash: 0, my_id: null,
  groups: [{ id: DESIGN, name: 'design', manager: true }, { id: OPS, name: 'Ops', manager: true }] };

test('boards are grouped by Group, Groups by name ignoring case, boards in list order', () => {
  const boards = [board('a', OPS), board('b', DESIGN), board('c', OPS), board('d', null)];
  const groups = groupBoards(boards);
  assert.deepEqual(groups.map((g) => g.name), ['design', 'Ops', '']);
  assert.deepEqual(groups[1].boards.map((b) => b.name), ['a', 'c']);
  assert.equal(groups[2].id, '', 'a board with no Group goes last');
  assert.deepEqual(groupBoards([]), []);
  assert.equal(groupBoards([board('a', OPS), board('b', OPS)]).length, 1, 'one Group: the list shows no heading');
});

test('a Group manager: New board, People and Trash, and the owner\'s menu on their Group\'s boards', () => {
  assert.deepEqual(listActions(mia), { create: true, trash: true, people: true });
  assert.equal(managesAGroup(mia), true);
  const items = values(cardMenuItems(t, board('b', DESIGN, 'group_manager'), { isAdmin: false, groups: mia.groups }));
  assert.deepEqual(items, ['rename', 'duplicate', 'refreshThumb', 'delete']);
  assert.equal(t('role.group_manager'), 'Can manage');
  assert.equal(es('role.group_manager'), 'Puede gestionar');
});

test('a Group member: New board, but no People; Trash only with a board in it', () => {
  assert.deepEqual(listActions(ana), { create: true, trash: false, people: false });
  assert.deepEqual(listActions({ ...ana, in_trash: 2 }), { create: true, trash: true, people: false });
  assert.equal(managesAGroup(ana), false);
  assert.deepEqual(values(cardMenuItems(t, board('b', DESIGN, 'editor'), { isAdmin: false, groups: ana.groups })), []);
});

test('a person in no Group: no New board, no People, no duplicate', () => {
  assert.deepEqual(listActions(eve), { create: false, trash: false, people: false });
  assert.deepEqual(values(cardMenuItems(t, board('b', DESIGN, 'owner'), { isAdmin: false, groups: [] })), ['rename', 'refreshThumb', 'delete']);
  assert.equal(copyGroup(board('b', DESIGN, 'owner'), eve), null);
});

test('the phone view stays read-only for all three', () => {
  for (const data of [mia, ana, eve, admin]) {
    assert.deepEqual(listActions(data, { phone: true }), { create: false, trash: false, people: false });
    assert.deepEqual(cardMenuItems(t, board('b', DESIGN, 'owner'), { isAdmin: data.is_admin, groups: data.groups, phone: true }), []);
  }
});

test('a copy goes to the board\'s own Group when the caller is in it, else their first Group', () => {
  assert.equal(copyGroup(board('b', DESIGN, 'owner'), ana), DESIGN);
  assert.equal(copyGroup(board('b', OPS, 'owner'), ana), DESIGN, 'Ana left Ops: the copy goes to Design');
  assert.equal(copyGroup(board('b', OPS, 'admin'), admin), OPS);
  assert.equal(copyGroup(board('b', OPS, 'group_manager'), mia), OPS);
});

test('New board starts on the last Group picked, while the person is still in it, else the first by name', () => {
  forgetGroup();
  assert.equal(presetGroup(mia.groups), DESIGN);
  assert.equal(presetGroup(mia.groups, OPS), OPS);
  assert.equal(presetGroup(ana.groups, OPS), DESIGN, 'no longer in Ops');
  assert.equal(presetGroup([]), null);
});

test('New board and duplicate send the chosen group_id', async () => {
  const calls = [];
  const answer = (kind) => (name, input) => { calls.push([kind, name, input]); return Promise.resolve({ ok: true }); };
  const api = makeApi({ query: answer('query'), sendEvent: answer('event') }, { log: { info() {}, error() {} } });
  await api.createBoard('Retro', OPS);
  await api.duplicateBoard('B'.repeat(16), 'Retro (copy)', DESIGN);
  assert.deepEqual(calls, [
    ['event', 'create_board', { name: 'Retro', group_id: OPS }],
    ['event', 'duplicate_board', { board_id: 'B'.repeat(16), name: 'Retro (copy)', group_id: DESIGN }],
  ]);
});

test('members panel: a Group manager with no members row can still be added, one with a row cannot', () => {
  const members = [
    { admin: true, id: null, display_name: 'Juan' },
    { group_manager: true, id: 'M'.repeat(16), display_name: 'Mia', group_name: 'design', member: false },
    { group_manager: true, id: 'B'.repeat(16), display_name: 'Ben', group_name: 'design', member: true, member_role: 'viewer' },
    { owner: true, id: 'O'.repeat(16), display_name: 'Olga', role: 'owner' },
  ];
  const people = [{ id: 'M'.repeat(16), display_name: 'Mia' }, { id: 'B'.repeat(16), display_name: 'Ben' },
    { id: 'A'.repeat(16), display_name: 'Ana' }];
  assert.deepEqual(candidates(people, members, '').map((p) => p.display_name), ['Mia', 'Ana']);
  assert.equal(t('members.groupManager', { group: 'Design' }), 'Can manage (Design)');
  assert.equal(es('members.groupManager', { group: 'Design' }), 'Puede gestionar (Design)');
});

test('the new strings exist in both languages', () => {
  for (const key of ['list.noGroup', 'newboard.group', 'members.groupManager']) {
    for (const tr of [t, es]) assert.notEqual(tr(key), key, key);
  }
});
