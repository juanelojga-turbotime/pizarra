// Share identifies people by email. Events still target person ids or Circle keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidates, circleRow, fold, typedPick } from '../../gui/ui/members.js';

const people = [
  { id: 'AnaAAAAAAAAAAAAA', display_name: 'Ana Torres', joined: true },
  { id: 'BenAAAAAAAAAAAAA', display_name: 'Ben Ruiz', joined: true },
  { id: 'CyAAAAAAAAAAAAAA', display_name: 'Cy Moreno', joined: false },
];
const members = [
  { admin: true, id: null, display_name: 'Juan' },
  { admin: false, id: 'BenAAAAAAAAAAAAA', display_name: 'Ben Ruiz' },
];

test('people already on the board are left out, by person id', () => {
  assert.deepEqual(candidates(people, members, '').map((p) => p.id), ['AnaAAAAAAAAAAAAA', 'CyAAAAAAAAAAAAAA']);
});

test('the search is by name, any case', () => {
  assert.deepEqual(candidates(people, members, '  moRE ').map((p) => p.id), ['CyAAAAAAAAAAAAAA']);
});

test('same name in People and the Circle needs a choice, a unique match or an exact address', () => {
  const person = { ...people[0], email: 'dana@example.com' };
  const other = { key: '0123456789abcdef', display_name: person.display_name, email: 'ana@example.com' };
  const find = (q) => candidates([person], members, q, [other]);
  assert.deepEqual(find('ANA TORRES').map((p) => p.email), [person.email, other.email]);
  assert.equal(typedPick(find('Ana Torres'), 'Ana Torres'), null);
  assert.equal(typedPick(find('example.com'), 'example.com'), null);
  assert.equal(typedPick(find(' DaNa@ '), ' DaNa@ '), person);
  assert.deepEqual(typedPick(find(' ANA@example.COM '), ' ANA@example.COM '), circleRow(other));
  assert.deepEqual(candidates([person], [{ id: 'other', email: other.email }], other.email), [],
    'an exact address already on the board cannot select a longer address');
  assert.equal(typedPick([person], '  '), null);
});

test('an address keeps its accents and plus tag, even when the Circle has no name', () => {
  const entry = { key: '0123456789abcdef', email: 'josé+work@example.com', display_name: '' };
  assert.equal(candidates([], [], 'jose+', [entry]).length, 0);
  assert.equal(candidates([], [], 'JOSÉ+WORK', [entry])[0].key, entry.key);
});

test('the search ignores accents, both ways (issue #18)', () => {
  const list = [{ id: 'JrAAAAAAAAAAAAAA', display_name: 'Juan Ramírez', joined: false }];
  assert.deepEqual(candidates(list, members, 'juan ramirez').map((p) => p.id), ['JrAAAAAAAAAAAAAA']);
  assert.deepEqual(candidates([{ ...list[0], display_name: 'Juan Ramirez' }], members, 'Ramírez').map((p) => p.id), ['JrAAAAAAAAAAAAAA']);
  assert.equal(fold('Araújo Holanda'), 'araujo holanda');
  assert.equal(fold('Łukasz Søren Straße'), 'lukasz soren strasse');
});

const circle = [{ key: '0123456789abcdef', display_name: 'Camila Vargas' }, { key: 'fedcba9876543210', display_name: 'Carla Araújo' }];

test('Circle people come after the People list, marked and keyed', () => {
  const found = candidates(people, members, '', circle);
  assert.deepEqual(found.map((p) => p.display_name), ['Ana Torres', 'Cy Moreno', 'Camila Vargas', 'Carla Araújo']);
  assert.deepEqual(found[2], circleRow(circle[0]));
  assert.equal(found[2].fromCircle, true);
  assert.equal(found[2].id, 'circle:0123456789abcdef');
  assert.equal(found[0].fromCircle, undefined);
});

test('Circle people are searched by name, ignoring accents', () => {
  assert.deepEqual(candidates(people, members, 'araujo', circle).map((p) => p.key), ['fedcba9876543210']);
  assert.deepEqual(candidates(people, members, 'Camila', []), [], 'without the Circle, nobody');
});

test('a typed name picks the only match, or the one whose whole name it is', () => {
  const list = [...people, circleRow({ key: 'aaaaaaaaaaaaaaaa', display_name: 'Dana Vélez' })];
  const find = (q) => typedPick(candidates(list, members, q), q)?.display_name ?? null;
  assert.equal(find('ana torres'), 'Ana Torres');
  assert.equal(find(' Ana Torres '), 'Ana Torres');
  assert.equal(find('ana'), null, 'Ana Torres and Dana Vélez both match, neither exactly');
  assert.equal(find('dana velez'), 'Dana Vélez');
  assert.equal(find(''), null);
  assert.equal(find('Ben Ruiz'), null, 'already on the board');
  assert.equal(find('Zoe'), null, 'absent from People and the Circle');
  assert.equal(typedPick(circle, 'Camila Vargas').key, circle[0].key);
});

// ---- "Who has access" (step 17), from fake list_members replies ----

import { makeT } from '../../gui/i18n.js';
import { makeApi } from '../../gui/api.js';
import {
  accessRows, listState, groupImpact, addHint, canChangeAccess, groupChange, groupLine, groupOptions, groupRoleOptions,
} from '../../gui/ui/members.js';

const en = makeT('en');
const es = makeT('es');
const pt = makeT('pt');
const OLGA = 'OlgaAAAAAAAAAAAA';
const ED = 'EdAAAAAAAAAAAAAA';
const VI = 'ViAAAAAAAAAAAAAA';
const GUS = 'GusAAAAAAAAAAAAA';

// list_members as the back end answers it: the Host row, the Owner, own rows,
// then the board's Group with its people.
const reply = (me) => ({
  me,
  members: [
    { host: true, owner: false, id: null, display_name: 'Juan', role: 'host', joined: true, color: 'indigo' },
    { host: false, owner: true, id: OLGA, display_name: 'Olga', role: 'owner', joined: true, color: 'red' },
    { host: false, owner: false, id: ED, display_name: 'Ed', role: 'editor', joined: true, color: 'green' },
    { host: false, owner: false, id: VI, display_name: 'Vi', role: 'viewer', joined: false, color: 'teal' },
  ],
  group: { id: 'g1', name: 'Design', role: 'editor', people: [
    { id: OLGA, display_name: 'Olga', joined: true, own_row: false, color: 'red' },
    { id: ED, display_name: 'Ed', joined: true, own_row: true, color: 'green' },
    { id: GUS, display_name: 'Gus', joined: false, own_row: false, color: 'olive' },
  ] },
});

test('who may change access: the Owner, the Host and Admins, never on a phone', () => {
  for (const role of ['owner', 'host', 'admin']) {
    assert.equal(canChangeAccess(role), true, role);
    assert.equal(canChangeAccess(role, { phone: true }), false, `${role} on a phone`);
  }
  for (const role of ['editor', 'viewer', 'group_manager', undefined]) assert.equal(canChangeAccess(role), false, role);
});

test('the Owner comes first, direct roles override the Group, and each person appears once', () => {
  const rows = accessRows(reply(OLGA), { canChange: true });
  assert.deepEqual(Object.values(rows).flat().map((r) => r.member.id), [OLGA, ED, VI, GUS]);
  assert.equal(rows.owner[0].you, true);
  assert.equal(rows.owner[0].editable, false);
  assert.deepEqual(rows.direct.map((r) => [r.inGroup, r.remove]), [[true, true], [false, true]]);
  assert.equal(rows.group[0].member.role, 'editor');
  assert.equal(rows.group[0].editable, false);
  assert.ok(rows.direct.every((r) => r.editable));
  assert.equal(rows.group[0].remove, false);
});

test('an Editor sees read-only rows and nobody can remove their own access', () => {
  const rows = accessRows(reply(ED));
  assert.ok(Object.values(rows).flat().every((r) => !r.editable && !r.remove));
  assert.equal(rows.direct[0].you, true);
  const own = accessRows(reply(ED), { canChange: true }).direct[0];
  assert.deepEqual([own.editable, own.remove], [true, false]);
});

test('a Host who owns the board appears once as Owner', () => {
  const data = reply('admin');
  data.members = [{ ...data.members[0], owner: true }, ...data.members.slice(2)];
  const rows = accessRows({ ...data, group: null }, { canChange: true });
  assert.deepEqual(rows.owner.map((r) => [r.member.display_name, r.you]), [['Juan', true]]);
  assert.equal(rows.group.length, 0);
});

test('five people per preview, independent toggles and search across hidden rows', () => {
  const entries = Array.from({ length: 65 }, (_, i) => ({ member: { display_name: 'García ' + i } }));
  const state = listState();
  const direct = () => state.section('direct', entries.slice(0, 13));
  const group = () => state.section('group', entries);
  assert.deepEqual([direct().open, direct().rows.length, direct().count], [true, 5, 13]);
  assert.equal(group().open, false);
  assert.equal(state.section('direct', entries.slice(0, 5)).more, false);
  state.toggle('direct', 'all');
  assert.equal(direct().rows.length, 13);
  state.toggle('direct', 'open');
  state.search('  garcia 64  ');
  assert.equal(direct().hidden, true);
  assert.equal(group().open, true);
  assert.deepEqual(group().rows, [entries[64]]);
  state.search('');
  assert.deepEqual([direct().open, direct().all, group().open], [false, true, false]);
  state.toggle('group', 'open');
  assert.equal(group().rows.length, 5);
  state.toggle('group', 'all');
  assert.equal(group().rows.length, 65);
  state.toggle('group', 'all');
  assert.equal(group().rows.length, 5);
  state.reveal('direct', 9);
  assert.equal(direct().open, true);
});

test('access search distinguishes identical names by address even inside a closed Group', () => {
  const rows = [{ member: { display_name: 'José', email: 'one@example.com' } },
    { member: { display_name: 'José', email: 'two@example.com' } }];
  const state = listState();
  state.search('jose');
  assert.equal(state.section('group', rows).count, 2);
  state.search(' TWO@ ');
  assert.deepEqual(state.section('group', rows).rows, [rows[1]]);
  state.search('');
  assert.equal(state.section('group', rows).open, false);
});

test('changing or unlinking a Group counts only people who depend on that Group', () => {
  const data = reply(OLGA);
  const next = { people: [{ id: OLGA }, { id: VI }, { id: 'new' }] };
  assert.deepEqual(groupImpact(data, next), { gain: [{ id: 'new' }], lose: [data.group.people[2]] });
  assert.deepEqual(groupImpact(data, null), { gain: [], lose: [data.group.people[2]] });
  assert.deepEqual(groupImpact(data, data.group), { gain: [], lose: [] });
});

test('the Group picker: "No group" first, then every Group; the Role: can view or can edit', () => {
  const opts = groupOptions(en, [{ id: 'g2', name: 'ops' }, { id: 'g1', name: 'Design' }]);
  assert.deepEqual(opts.map((o) => o.label), ['No group', 'Design', 'ops']);
  assert.equal(opts[0].value, '');
  // list_groups failed: the board's own Group is still there.
  assert.deepEqual(groupOptions(en, [], { id: 'g1', name: 'Design' }).map((o) => o.value), ['', 'g1']);
  assert.deepEqual(groupRoleOptions(en).map((o) => [o.value, o.label]), [['viewer', 'can view'], ['editor', 'can edit']]);
  assert.deepEqual(groupRoleOptions(es).map((o) => o.label), ['puede ver', 'puede editar']);
  assert.deepEqual(groupRoleOptions(pt).map((o) => o.label), ['pode ver', 'pode editar']);
});

test('read-only, the top says the Group and its Role in plain text', () => {
  assert.equal(groupLine(en, { id: 'g1', name: 'Design', role: 'editor' }), 'Group: Design · can edit');
  assert.equal(groupLine(es, { id: 'g1', name: 'Design', role: 'editor' }), 'Grupo: Design · puede editar');
  assert.equal(groupLine(pt, null), 'Sem grupo');
  assert.equal(groupLine(en, null), 'No group');
});

test('the hint names the Host for everyone but the Host', () => {
  assert.equal(addHint(en, { isHost: false, hostName: 'Juan' }),
    "Not here? Only people in Juan's Circle can be added. Ask Juan to connect with them in Pana and share Whiteboard with them.");
  assert.equal(addHint(en, { isHost: false, hostName: '' }),
    "Not here? Only people in the Host's Circle can be added. Ask the Host to connect with them in Pana and share Whiteboard with them.");
  assert.equal(addHint(en, { isHost: true, hostName: 'Juan' }),
    'Not here? Only people in your Circle can be added. Connect with them in Pana and share Whiteboard with them, then pick them here.');
  assert.match(addHint(es, { isHost: true, hostName: 'Juan' }), /^¿No está\? Solo se puede agregar a personas de tu Círculo/);
  assert.match(addHint(pt, { isHost: true, hostName: 'Juan' }), /^Não está aqui\? Só é possível adicionar pessoas do seu Círculo/);
  assert.match(addHint(es, { isHost: false, hostName: 'Juan' }), /^¿No está\? Solo se puede agregar a personas del Círculo de Juan\. Pide a Juan/);
  assert.match(addHint(pt, { isHost: false, hostName: 'Juan' }), /^Não está aqui\? Só é possível adicionar pessoas do Círculo de Juan\. Peça a Juan/);
});

test('Share names the board in all three languages', () => {
  assert.equal(en('members.title', { board: 'Plan' }), 'Share “Plan”');
  assert.equal(es('members.title', { board: 'Plan' }), 'Compartir «Plan»');
  assert.equal(pt('members.title', { board: 'Plan' }), 'Compartilhar “Plan”');
  for (const tr of [en, es, pt]) assert.equal(tr('members.makeOwner'), 'members.makeOwner');
});

test('the picker leaves out the Host, the Owner and own rows, but offers a Group person without one', () => {
  const people = [{ id: OLGA, display_name: 'Olga' }, { id: ED, display_name: 'Ed' }, { id: GUS, display_name: 'Gus' },
    { id: 'NoaAAAAAAAAAAAAA', display_name: 'Noa' }];
  assert.deepEqual(candidates(people, reply(OLGA).members, '').map((p) => p.display_name), ['Gus', 'Noa']);
});

test('set_board_group sends the board and the Group ("" for No group), with no Role', async () => {
  const sent = [];
  const trick = { query: async () => ({ ok: true }), sendEvent: async (name, input) => { sent.push([name, input]); return { ok: true, board: {} }; } };
  const api = makeApi(trick, { log: {} });
  await api.setBoardGroup('B'.repeat(16), 'g1');
  await api.setBoardGroup('B'.repeat(16), '');
  assert.deepEqual(sent, [
    ['set_board_group', { board_id: 'B'.repeat(16), group_id: 'g1', group_role: '' }],
    ['set_board_group', { board_id: 'B'.repeat(16), group_id: '', group_role: '' }],
  ]);
  assert.equal(typeof api.setOwner, 'undefined', 'no handover since 0.16.0');
});

// A Group always gets "can edit" (11 Dec 2026): a pick sends the Group only.
test('groupChange: a new Group or No group, with its Toast; the same Group sends nothing', () => {
  const a = { id: 'GA', name: 'A', role: 'editor' };
  assert.deepEqual(groupChange(a, { group: 'GB' }), { groupId: 'GB', toast: 'members.groupSaved' });
  assert.deepEqual(groupChange(null, { group: 'GB' }), { groupId: 'GB', toast: 'members.groupSaved' });
  assert.deepEqual(groupChange(a, { group: '' }), { groupId: '', toast: 'members.groupSaved' });
  assert.equal(groupChange(a, { group: 'GA' }), null);
  assert.equal(groupChange(null, { group: '' }), null);
  assert.equal(groupChange(a, { role: 'viewer' }), null, 'no Role pick any more');
  for (const t of [en, es, pt]) assert.equal(t('members.groupRoleSaved'), 'members.groupRoleSaved');
});
