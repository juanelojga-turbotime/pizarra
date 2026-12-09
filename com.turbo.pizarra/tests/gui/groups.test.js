// The Groups view in People (issue #77): what the admin and a Group manager see
// and may do, and the calls it sends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { makeApi } from '../../gui/api.js';
import {
  addable, canRemoveFromGroup, groupLines, groupMenuItems, managersFirst, personMenuItems, visibleGroups,
} from '../../gui/ui/groups.js';
import { groupsByPerson } from '../../gui/ui/people.js';

const t = makeT('en');
const es = makeT('es');
const nameOf = (p) => p.display_name;

const design = {
  id: 'g1', name: 'Design', count: 3, boards: 2, manager: true,
  managers: [{ id: 'ana', display_name: 'Ana' }],
  people: [
    { id: 'bo', display_name: 'Bo', manager: false, joined: true },
    { id: 'ana', display_name: 'Ana', manager: true, joined: true },
    { id: 'cy', display_name: 'Cy', manager: true, joined: false },
  ],
};
const client = { id: 'g2', name: 'client X', count: 0, boards: 0, manager: false, managers: [] };

const admin = { isAdmin: true, myId: null };
const ana = { isAdmin: false, myId: 'ana' }; // a Group manager of Design

test('the admin sees every Group; a Group manager only those they manage, by name', () => {
  assert.deepEqual(visibleGroups([design, client], true).map((g) => g.name), ['client X', 'Design']);
  assert.deepEqual(visibleGroups([design, client], false).map((g) => g.name), ['Design']);
  assert.deepEqual(visibleGroups(undefined, false), []);
});

test('only the admin gets a Group menu: Rename, and Delete only when the Group has no boards', () => {
  assert.deepEqual(groupMenuItems(t, design, false), []);
  const withBoards = groupMenuItems(t, design, true);
  assert.deepEqual(withBoards.map((i) => i.value), ['rename', 'delete']);
  assert.equal(withBoards[1].disabled, true);
  assert.equal(withBoards[1].label, 'Delete: delete its boards first');
  const empty = groupMenuItems(t, client, true);
  assert.equal(empty[1].disabled, undefined);
  assert.equal(empty[1].destructive, true);
  assert.equal(empty[1].label, 'Delete');
});

test('the admin may make and unmake managers and remove anyone', () => {
  const [bo, anaRow] = [design.people[0], design.people[1]];
  assert.deepEqual(personMenuItems(t, bo, admin).map((i) => [i.value, i.label]),
    [['manager', 'Make manager'], ['remove', 'Remove from Group']]);
  assert.deepEqual(personMenuItems(t, anaRow, admin).map((i) => i.value), ['unmanager', 'remove']);
});

test('a Group manager never picks managers; removes members and themself, not another manager', () => {
  const [bo, anaRow, cy] = design.people;
  assert.deepEqual(personMenuItems(t, bo, ana).map((i) => i.value), ['remove']);
  assert.deepEqual(personMenuItems(t, anaRow, ana).map((i) => i.value), ['remove']);
  assert.deepEqual(personMenuItems(t, cy, ana), []);
  assert.equal(canRemoveFromGroup(cy, ana), false);
  // Without the caller's id, a Group manager is not offered any manager row.
  assert.equal(canRemoveFromGroup(anaRow, { isAdmin: false, myId: null }), false);
  assert.equal(canRemoveFromGroup(cy, admin), true);
});

test('a Group lists its managers first, then by name', () => {
  assert.deepEqual(managersFirst(design.people).map((p) => p.id), ['ana', 'cy', 'bo']);
  assert.deepEqual(managersFirst(undefined), []);
});

test('"Add people" offers the People list minus the Group, searched by name without case or accents', () => {
  const people = [
    { id: 'ana', display_name: 'Ana' }, { id: 'jose', display_name: 'José Pérez' },
    { id: 'lu', display_name: 'Lucía' }, { id: 'bo', display_name: 'Bo' },
  ];
  assert.deepEqual(addable(people, design).map((p) => p.id), ['jose', 'lu']);
  assert.deepEqual(addable(people, design, ' perez ').map((p) => p.id), ['jose']);
  assert.deepEqual(addable(people, design, 'LUCIA').map((p) => p.id), ['lu']);
  assert.deepEqual(addable(people, client).map((p) => p.id), ['ana', 'jose', 'lu', 'bo']);
});

test('a Group row says its people, boards and managers, in both languages', () => {
  assert.deepEqual(groupLines(t, design, nameOf), ['3 people · 2 boards', 'Managers: Ana']);
  assert.deepEqual(groupLines(t, { ...client, count: 1, boards: 1 }, nameOf), ['1 person · 1 board', 'No manager yet']);
  assert.deepEqual(groupLines(es, design, nameOf), ['3 personas · 2 tableros', 'Responsables: Ana']);
});

test('the People list knows each person\'s Groups from list_groups', () => {
  const other = { id: 'g3', name: 'Ops', people: [{ id: 'bo', manager: true }] };
  assert.deepEqual(groupsByPerson([design, client, other]), {
    bo: [{ name: 'Design', manager: false }, { name: 'Ops', manager: true }],
    ana: [{ name: 'Design', manager: true }],
    cy: [{ name: 'Design', manager: true }],
  });
});

test('the Group calls send what the back end reads', async () => {
  const sent = [];
  const trick = {
    query: async (name, input) => { sent.push([name, input]); return { ok: true, groups: [] }; },
    sendEvent: async (name, input) => { sent.push([name, input]); return { ok: true }; },
  };
  const api = makeApi(trick, { log: {} });
  await api.listGroups();
  await api.createGroup('Design');
  await api.renameGroup('g1', 'Design team');
  await api.deleteGroup('g1');
  await api.setGroupManager('g1', 'bo', 1);
  await api.addGroupPerson('g1', ['bo', 'cy']);
  await api.removeGroupPerson('g1', 'bo');
  assert.deepEqual(sent, [
    ['list_groups', {}],
    ['create_group', { name: 'Design' }],
    ['rename_group', { group_id: 'g1', name: 'Design team' }],
    ['delete_group', { group_id: 'g1' }],
    ['set_group_manager', { group_id: 'g1', person_id: 'bo', manager: true }],
    // Event fields are scalars: the list travels as a JSON string.
    ['add_group_person', { group_id: 'g1', person_ids: '["bo","cy"]' }],
    ['remove_group_person', { group_id: 'g1', person_id: 'bo' }],
  ]);
});
