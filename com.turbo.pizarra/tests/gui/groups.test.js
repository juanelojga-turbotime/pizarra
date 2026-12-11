// The Groups view in People, the Host's only (step 17): the Group rows, the
// delete warning with the board count, "Add people" from People and the
// Host's Circle, and the calls it sends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { makeApi } from '../../gui/api.js';
import { addable, deleteWarning, groupMenuItems, peopleCount, sortGroups, splitPicked } from '../../gui/ui/groups.js';
import { memberRow } from '../../gui/ui/list.js';

const t = makeT('en');
const es = makeT('es');
const pt = makeT('pt');

const design = {
  id: 'g1', name: 'Design', count: 5, boards: 2,
  people: [
    { id: 'bo', display_name: 'Bo', joined: true, color: 'red' },
    { id: 'ana', display_name: 'Ana', joined: true, color: 'green' },
    { id: 'cy', display_name: 'Cy', joined: false, color: 'teal' },
    { id: 'di', display_name: 'Di', joined: true, color: 'blue' },
    { id: 'ed', display_name: 'Ed', joined: true, color: 'olive' },
  ],
};
const client = { id: 'g2', name: 'client X', count: 0, boards: 0, people: [] };

test('Groups are listed by name, ignoring case', () => {
  assert.deepEqual(sortGroups([design, client]).map((g) => g.name), ['client X', 'Design']);
  assert.deepEqual(sortGroups(undefined), []);
});

test('a Group row shows an AvatarGroup ("+N" past three) and "{n} people"', () => {
  const row = memberRow(t, design.people.map((p) => ({ name: p.display_name, color: p.color })));
  assert.deepEqual(row.avatars.map((a) => a.initial), ['B', 'A', 'C']);
  assert.equal(row.more.text, '+2');
  assert.equal(peopleCount(t, 5), '5 people');
  assert.equal(peopleCount(t, 1), '1 person');
  assert.equal(peopleCount(es, 5), '5 personas');
  assert.equal(peopleCount(pt, 5), '5 pessoas');
});

test('Delete is never disabled, and says how many boards lose the Group\'s access', () => {
  const items = groupMenuItems(t);
  assert.deepEqual(items.filter((i) => i.value).map((i) => i.value), ['rename', 'delete']);
  const del = items.find((i) => i.value === 'delete');
  assert.equal(del.disabled, undefined);
  assert.equal(del.destructive, true);
  assert.equal(deleteWarning(t, design),
    '2 boards will lose this Group\'s access. They keep their Owner and their own rows. Its people stay in People.');
  assert.match(deleteWarning(t, { boards: 1 }), /^1 board will lose/);
  assert.equal(deleteWarning(t, client), 'No board uses this Group. Its people stay in People.');
  assert.match(deleteWarning(es, design), /^2 tableros perderán/);
  assert.match(deleteWarning(pt, design), /^2 quadros perderão/);
});

test('"Add people" offers People minus the Group, then the Host\'s Circle, searched by name', () => {
  const people = [
    { id: 'ana', display_name: 'Ana' }, { id: 'jose', display_name: 'José Pérez', email: 'jose@x.com' },
    { id: 'lu', display_name: 'Lucía' },
  ];
  const circle = [{ key: '0123456789abcdef', display_name: 'Camila Vargas', email: 'camila@x.com' }];
  const all = addable(people, design, '', circle);
  assert.deepEqual(all.map((p) => p.id), ['jose', 'lu', 'circle:0123456789abcdef']);
  assert.equal(all[2].fromCircle, true);
  assert.equal(all[2].key, '0123456789abcdef');
  assert.deepEqual(addable(people, design, ' perez ', circle).map((p) => p.id), ['jose']);
  assert.deepEqual(addable(people, design, 'camila', circle).map((p) => p.id), ['circle:0123456789abcdef']);
  assert.deepEqual(addable(people, client).map((p) => p.id), ['ana', 'jose', 'lu']);
});

test('the ticks split into person ids and Circle keys', () => {
  assert.deepEqual(splitPicked(['jose', 'circle:0123456789abcdef', 'lu']),
    { personIds: ['jose', 'lu'], circleKeys: ['0123456789abcdef'] });
  assert.deepEqual(splitPicked([]), { personIds: [], circleKeys: [] });
});

test('the Group strings read in three languages', () => {
  assert.equal(t('groups.removeConfirm'), 'They lose the boards they could open only through this Group.');
  assert.equal(es('groups.remove'), 'Quitar del grupo');
  assert.equal(pt('groups.addPeople'), 'Adicionar pessoas');
  assert.equal(pt('groups.new'), 'Novo grupo');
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
  await api.addGroupPerson('g1', ['bo', 'cy'], ['0123456789abcdef']);
  await api.addGroupPerson('g1', ['bo']);
  await api.removeGroupPerson('g1', 'bo');
  assert.deepEqual(sent, [
    ['list_groups', {}],
    ['create_group', { name: 'Design' }],
    ['rename_group', { group_id: 'g1', name: 'Design team' }],
    ['delete_group', { group_id: 'g1' }],
    // Event fields are scalars: the lists travel as JSON strings.
    ['add_group_person', { group_id: 'g1', person_ids: '["bo","cy"]', circle_keys: '["0123456789abcdef"]' }],
    ['add_group_person', { group_id: 'g1', person_ids: '["bo"]', circle_keys: '[]' }],
    ['remove_group_person', { group_id: 'g1', person_id: 'bo' }],
  ]);
  assert.equal(typeof api.setGroupManager, 'undefined', 'no Group managers since 0.16.0');
});
