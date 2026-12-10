// The board list and New board for step 17 (whiteboard-frontend.md, section
// 15): one grid with a filter (All, Mine, Shared with me, each Group) driven
// by each board's `via` and `group_id`, the Role Badge rule for the Host and
// Admins, the New board Group picker set to "No group", and duplicate sending
// no Group. Fake list_boards replies as the back end sends them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { makeApi } from '../../gui/api.js';
import { filterBoards, filterOptions, listActions, pickedFilter, roleBadge, setFilter } from '../../gui/ui/list.js';
import { groupChoices } from '../../gui/ui/newboard.js';

const t = makeT('en');
const es = makeT('es');
const pt = makeT('pt');

const DESIGN = 'D'.repeat(16);
const OPS = 'O'.repeat(16);
const NAMES = { [DESIGN]: 'Design', [OPS]: 'ops' };
const board = (id, role, via, group = null, groupRole = null) => ({
  id: id.repeat(16), name: id, role, via, updated_at: 1, element_count: 0,
  group_id: group, group_name: NAMES[group] || null, group_role: group ? groupRole || 'viewer' : null, members: [],
});
const groups = [{ id: DESIGN, name: 'Design' }, { id: OPS, name: 'ops' }];

// list_boards for a Collaborator: one board of theirs, one shared by a row,
// one through the Design Group.
const collaborator = {
  is_host: false, is_admin: false, admin_name: 'Juan', groups, in_trash: 0,
  boards: [board('a', 'owner', 'owner'), board('b', 'editor', 'row', OPS), board('c', 'viewer', 'group', DESIGN)],
};
// list_boards for the Host: every board; one is theirs.
const host = {
  is_host: true, is_admin: true, admin_name: 'Juan', groups, in_trash: 0,
  boards: [board('h', 'host', 'owner'), board('x', 'host', 'all', DESIGN), board('y', 'host', 'all')],
};
// list_boards for an Admin: one board of theirs, one with a row, the rest by their mark.
const admin = {
  is_host: false, is_admin: true, admin_name: 'Juan', groups, in_trash: 0,
  boards: [board('m', 'admin', 'owner', OPS), board('r', 'admin', 'row'), board('z', 'admin', 'all', DESIGN)],
};
const names = (list) => list.map((b) => b.name);

test('the filter offers All, Mine, Shared with me, then each Group', () => {
  assert.deepEqual(filterOptions(t, collaborator).map((o) => o.label), ['All', 'Mine', 'Shared with me', 'Design', 'ops']);
  assert.deepEqual(filterOptions(t, collaborator).map((o) => o.value), ['all', 'mine', 'shared', `group:${DESIGN}`, `group:${OPS}`]);
  assert.deepEqual(filterOptions(es, { groups: [] }).map((o) => o.label), ['Todos', 'Míos', 'Compartidos conmigo']);
  assert.deepEqual(filterOptions(pt, { groups: [] }).map((o) => o.label), ['Todos', 'Meus', 'Compartilhados comigo']);
  assert.equal(t('list.filter'), 'Show');
  assert.equal(es('list.filterEmpty'), 'No hay tableros aquí.');
});

test('a Collaborator: Mine is what they own, Shared with me a row or the Group, a Group its boards', () => {
  const { boards } = collaborator;
  assert.deepEqual(names(filterBoards(boards, 'all')), ['a', 'b', 'c']);
  assert.deepEqual(names(filterBoards(boards, 'mine')), ['a']);
  assert.deepEqual(names(filterBoards(boards, 'shared')), ['b', 'c']);
  assert.deepEqual(names(filterBoards(boards, `group:${DESIGN}`)), ['c']);
  assert.deepEqual(names(filterBoards(boards, `group:${OPS}`)), ['b']);
  assert.deepEqual(filterBoards([], 'mine'), []);
});

test('the Host and Admins: a board reached only by their mark shows under All and its Group only', () => {
  assert.deepEqual(names(filterBoards(host.boards, 'mine')), ['h']);
  assert.deepEqual(names(filterBoards(host.boards, 'shared')), []);
  assert.deepEqual(names(filterBoards(host.boards, `group:${DESIGN}`)), ['x']);
  assert.deepEqual(names(filterBoards(admin.boards, 'mine')), ['m']);
  assert.deepEqual(names(filterBoards(admin.boards, 'shared')), ['r']);
});

test('the filter starts on All, is kept for the tab, and falls back when its Group is gone', () => {
  setFilter('all');
  assert.equal(pickedFilter(collaborator), 'all');
  setFilter(`group:${OPS}`);
  assert.equal(pickedFilter(collaborator), `group:${OPS}`);
  assert.equal(pickedFilter({ ...collaborator, groups: [groups[0]] }), 'all', 'ops was deleted');
  setFilter('mine');
  assert.equal(pickedFilter(collaborator), 'mine');
  setFilter('all');
});

test('the Badge: a Collaborator sees their Role on each card', () => {
  assert.deepEqual(collaborator.boards.map((b) => roleBadge(b)?.role), ['owner', 'editor', 'viewer']);
  assert.equal(t(`role.${roleBadge(collaborator.boards[1]).role}`), 'Editor');
});

test('the Badge: the Host and Admins see "Owner" only on boards they own, and no Badge otherwise', () => {
  assert.deepEqual(host.boards.map((b) => roleBadge(b)?.role ?? null), ['owner', null, null]);
  assert.deepEqual(admin.boards.map((b) => roleBadge(b)?.role ?? null), ['owner', null, null]);
  for (const tr of [t, es, pt]) assert.notEqual(tr('role.owner'), 'role.owner');
  assert.equal(pt('role.owner'), 'Dono');
});

test('everyone creates boards; People only for the Host; nothing on a phone', () => {
  assert.deepEqual(listActions(collaborator), { create: true, trash: true, people: false });
  assert.deepEqual(listActions(admin), { create: true, trash: true, people: false });
  assert.deepEqual(listActions(host), { create: true, trash: true, people: true });
  for (const data of [collaborator, admin, host]) {
    assert.deepEqual(listActions(data, { phone: true }), { create: false, trash: false, people: false });
  }
});

test('New board: the Group picker starts on "No group", then every Group by name', () => {
  assert.deepEqual(groupChoices(t, [{ id: OPS, name: 'ops' }, { id: DESIGN, name: 'Design' }]),
    [{ value: '', label: 'No group' }, { value: DESIGN, label: 'Design' }, { value: OPS, label: 'ops' }]);
  assert.deepEqual(groupChoices(t, []), [{ value: '', label: 'No group' }], 'the picker shows with "No group" alone');
  assert.equal(groupChoices(es, [])[0].label, 'Sin grupo');
  assert.equal(groupChoices(pt, [])[0].label, 'Sem grupo');
  assert.equal(t('newboard.group'), 'Group');
});

test('New board sends the chosen group_id ("" for No group); duplicate sends no Group', async () => {
  const calls = [];
  const answer = (kind) => (name, input) => { calls.push([kind, name, input]); return Promise.resolve({ ok: true }); };
  const api = makeApi({ query: answer('query'), sendEvent: answer('event') }, { log: { info() {}, error() {} } });
  await api.createBoard('Retro', OPS);
  await api.createBoard('Plan', '');
  await api.duplicateBoard('B'.repeat(16), 'Retro (copy)');
  assert.deepEqual(calls, [
    ['event', 'create_board', { name: 'Retro', group_id: OPS }],
    ['event', 'create_board', { name: 'Plan', group_id: '' }],
    ['event', 'duplicate_board', { board_id: 'B'.repeat(16), name: 'Retro (copy)' }],
  ]);
});
