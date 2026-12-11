// The members picker (whiteboard-frontend.md, section 15): people are found by
// name and named by their person id; the email plays no part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidates, circleRow, fold, pickMessage, typedPick } from '../../gui/ui/members.js';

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

test('an email is not searched', () => {
  const withEmail = people.map((p) => ({ ...p, email: `${p.display_name.split(' ')[0].toLowerCase()}@example.com` }));
  assert.deepEqual(candidates(withEmail, members, 'example.com'), []);
});

test('the search ignores accents, both ways (issue #18)', () => {
  const list = [{ id: 'JrAAAAAAAAAAAAAA', display_name: 'Juan Ramírez', joined: false }];
  assert.deepEqual(candidates(list, members, 'juan ramirez').map((p) => p.id), ['JrAAAAAAAAAAAAAA']);
  assert.deepEqual(candidates([{ ...list[0], display_name: 'Juan Ramirez' }], members, 'Ramírez').map((p) => p.id), ['JrAAAAAAAAAAAAAA']);
  assert.equal(fold('Araújo Holanda'), 'araujo holanda');
  assert.equal(fold('Łukasz Søren Straße'), 'lukasz soren strasse');
});

test('"no one matches" only when nobody in the People list matches, members included', () => {
  assert.equal(pickMessage(people, 'Ben Ruiz'), 'members.pickSomeone', 'Ben is on the board, but in the list');
  assert.equal(pickMessage(people, 'Zoe'), 'members.noMatch');
  assert.equal(pickMessage(people, '  '), 'members.pickSomeone');
  assert.equal(pickMessage(people, 'ana'), 'members.pickSomeone');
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

test('"no one matches" looks in the Circle too', () => {
  assert.equal(pickMessage(people, 'Camila', circle), 'members.pickSomeone');
  assert.equal(pickMessage(people, 'Camila'), 'members.noMatch');
});

test('a typed name picks the only match, or the one whose whole name it is', () => {
  const list = [...people, circleRow({ key: 'aaaaaaaaaaaaaaaa', display_name: 'Dana Vélez' })];
  const find = (q) => typedPick(candidates(list, members, q), q)?.display_name ?? null;
  assert.equal(find('ana torres'), 'Ana Torres');
  assert.equal(find(' Ana Torres '), 'Ana Torres');
  assert.equal(find('ana'), null, 'Ana Torres and Dana Vélez both match, neither exactly');
  assert.equal(find('dana velez'), 'Dana Vélez');
  assert.equal(find(''), null);
});

// ---- "Who has access" (step 17), from fake list_members replies ----

import { makeT } from '../../gui/i18n.js';
import { makeApi } from '../../gui/api.js';
import {
  accessRows, addHint, canChangeAccess, groupChange, groupLine, groupOptions, groupPeopleShown, groupRoleOptions,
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
  group: { id: 'g1', name: 'Design', role: 'viewer', people: [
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

test('for the Owner: the Host row, the Owner row, then own rows with a Selector and remove', () => {
  const rows = accessRows(reply(OLGA), { canChange: canChangeAccess('owner') });
  assert.deepEqual(rows.map((r) => r.kind), ['host', 'owner', 'row', 'row']);
  assert.deepEqual(rows.map((r) => [r.selector, r.remove]), [[false, false], [false, false], [true, true], [true, true]]);
  assert.equal(rows[1].you, true, 'the Owner is "you"');
});

test('for an Editor: the same rows, read-only, and never a remove button on their own row', () => {
  const rows = accessRows(reply(ED), { canChange: canChangeAccess('editor') });
  assert.deepEqual(rows.map((r) => r.kind), ['host', 'owner', 'row', 'row']);
  assert.ok(rows.every((r) => !r.selector && !r.remove));
  assert.equal(rows[2].you, true);
  // Even someone who can change it never removes themself.
  const own = accessRows({ ...reply(ED) }, { canChange: true })[2];
  assert.deepEqual([own.selector, own.remove], [true, false]);
});

test('the Host is "you" when list_members says me: "admin"; a Host-owned board has no second row', () => {
  const data = reply('admin');
  data.members = [{ ...data.members[0], owner: true }, ...data.members.slice(2)];
  const rows = accessRows(data, { canChange: true });
  assert.deepEqual(rows.map((r) => r.kind), ['host', 'row', 'row']);
  assert.equal(rows[0].you, true);
});

test('the Group\'s people shown read-only leave out the Owner and the Host, and keep own rows marked (issue #185)', () => {
  const shown = groupPeopleShown(reply(OLGA));
  assert.deepEqual(shown.map((p) => [p.display_name, p.ownRole]), [['Ed', 'editor'], ['Gus', null]]);
  assert.deepEqual(groupPeopleShown({ ...reply(OLGA), group: null }), []);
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
  assert.equal(groupLine(en, { id: 'g1', name: 'Design', role: 'viewer' }), 'Group: Design · can view');
  assert.equal(groupLine(es, { id: 'g1', name: 'Design', role: 'editor' }), 'Grupo: Design · puede editar');
  assert.equal(groupLine(pt, null), 'Sem grupo');
  assert.equal(groupLine(en, null), 'No group');
});

test('the hint names the Host for everyone but the Host', () => {
  assert.equal(addHint(en, { isHost: false, hostName: 'Juan' }),
    'Not here? Ask Juan to connect with them in Pana and share Whiteboard with them.');
  assert.match(addHint(en, { isHost: false, hostName: '' }), /^Not here\? Ask the Host/);
  assert.match(addHint(en, { isHost: true, hostName: 'Juan' }), /share button of this frame/);
  assert.match(addHint(es, { isHost: false, hostName: 'Juan' }), /^¿No está\? Pide a Juan/);
  assert.match(addHint(pt, { isHost: false, hostName: 'Juan' }), /^Não está aqui\? Peça a Juan/);
});

test('the panel is "Who has access" in three languages, with no "Make owner"', () => {
  assert.equal(en('members.title'), 'Who has access');
  assert.equal(es('members.title'), 'Quién tiene acceso');
  assert.equal(pt('members.title'), 'Quem tem acesso');
  for (const tr of [en, es, pt]) assert.equal(tr('members.makeOwner'), 'members.makeOwner');
});

test('the picker leaves out the Host, the Owner and own rows, but offers a Group person without one', () => {
  const people = [{ id: OLGA, display_name: 'Olga' }, { id: ED, display_name: 'Ed' }, { id: GUS, display_name: 'Gus' },
    { id: 'NoaAAAAAAAAAAAAA', display_name: 'Noa' }];
  assert.deepEqual(candidates(people, reply(OLGA).members, '').map((p) => p.display_name), ['Gus', 'Noa']);
});

test('set_board_group sends the board, the Group ("" for No group) and the Group\'s Role', async () => {
  const sent = [];
  const trick = { query: async () => ({ ok: true }), sendEvent: async (name, input) => { sent.push([name, input]); return { ok: true, board: {} }; } };
  const api = makeApi(trick, { log: {} });
  await api.setBoardGroup('B'.repeat(16), 'g1', 'editor');
  await api.setBoardGroup('B'.repeat(16), '', 'viewer');
  assert.deepEqual(sent, [
    ['set_board_group', { board_id: 'B'.repeat(16), group_id: 'g1', group_role: 'editor' }],
    ['set_board_group', { board_id: 'B'.repeat(16), group_id: '', group_role: 'viewer' }],
  ]);
  assert.equal(typeof api.setOwner, 'undefined', 'no handover since 0.16.0');
});

// Issue #184, bug 3: another Group always starts at "can view", even when the
// last Group had "can edit"; only the Role Selector gives "can edit".
test('groupChange: another Group starts at can view', () => {
  const a = { id: 'GA', name: 'A', role: 'editor' };
  assert.deepEqual(groupChange(a, { group: 'GB' }), { groupId: 'GB', groupRole: 'viewer', toast: 'members.groupSaved' });
  assert.deepEqual(groupChange(null, { group: 'GB' }), { groupId: 'GB', groupRole: 'viewer', toast: 'members.groupSaved' });
  assert.deepEqual(groupChange(a, { group: '' }), { groupId: '', groupRole: 'viewer', toast: 'members.groupSaved' });
  assert.equal(groupChange(a, { group: 'GA' }), null);
  assert.equal(groupChange(null, { group: '' }), null);
});

test('groupChange: the Role Selector changes only the Role, with its own Toast', () => {
  const a = { id: 'GA', name: 'A', role: 'viewer' };
  assert.deepEqual(groupChange(a, { role: 'editor' }), { groupId: 'GA', groupRole: 'editor', toast: 'members.groupRoleSaved' });
  assert.equal(groupChange(a, { role: 'viewer' }), null);
  assert.equal(groupChange(null, { role: 'editor' }), null);
  for (const t of [en, es, pt]) assert.notEqual(t('members.groupRoleSaved'), t('members.groupSaved'));
});
