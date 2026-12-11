// The Host's People list (step 17): the row menu with Make Admin / Remove Admin
// and Remove from Whiteboard, the Host-only rule, the sharing steps, the
// Groups as Badges, and the call that marks an Admin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { makeApi } from '../../gui/api.js';
import { groupsByPerson, hostMenuItems, personLine, personMenuItems, shareSteps, showsPeople } from '../../gui/ui/people.js';
import { listActions } from '../../gui/ui/list.js';

const t = makeT('en');
const es = makeT('es');
const pt = makeT('pt');
const values = (items) => items.filter((i) => i.value).map((i) => i.value);

test('People is the Host\'s only: not for an Admin, a Collaborator, or on a phone', () => {
  const host = { is_host: true, is_admin: true };
  const admin = { is_host: false, is_admin: true };
  const collaborator = { is_host: false, is_admin: false };
  assert.equal(showsPeople(host), true);
  assert.equal(showsPeople(admin), false);
  assert.equal(showsPeople(collaborator), false);
  assert.equal(showsPeople(host, { phone: true }), false);
  assert.equal(listActions(host).people, true);
  assert.equal(listActions(admin).people, false);
  assert.equal(listActions(collaborator).people, false);
  // The 0.15.x field is gone: an old reply with only is_host_owner shows no People.
  assert.equal(listActions({ is_host_owner: true, is_admin: true }).people, false);
});

test('a person who is not an Admin can be made one, and removed from Whiteboard', () => {
  const items = personMenuItems(t, { id: 'a', admin: false });
  assert.deepEqual(values(items), ['rename', 'admin', 'remove']);
  assert.equal(items[1].label, 'Make Admin');
  assert.equal(items.find((i) => i.value === 'remove').label, 'Remove from Whiteboard');
  assert.equal(items.find((i) => i.value === 'remove').destructive, true);
  assert.equal(personMenuItems(es, { id: 'a' })[1].label, 'Hacer admin');
  assert.equal(personMenuItems(pt, { id: 'a' })[1].label, 'Tornar admin');
});

test('an Admin can be unmarked', () => {
  const items = personMenuItems(t, { id: 'a', admin: true });
  assert.deepEqual(values(items), ['rename', 'unadmin', 'remove']);
  assert.equal(items[1].label, 'Remove Admin');
  assert.equal(personMenuItems(es, { id: 'a', admin: true })[3].label, 'Quitar de Whiteboard');
});

test('the Host\'s own row has Rename only, and reads "Host · you" in three languages', () => {
  assert.deepEqual(values(hostMenuItems(t)), ['rename']);
  assert.equal(t('people.hostYou'), 'Host · you');
  assert.equal(es('people.hostYou'), 'Anfitrión · tú');
  assert.equal(pt('people.hostYou'), 'Anfitrião · você');
});

test('the three sharing steps are numbered', () => {
  const steps = shareSteps(t);
  assert.equal(steps.length, 3);
  assert.match(steps[0], /^1\. /);
  assert.match(steps[1], /share button/);
  assert.match(steps[2], /^3\. They appear here when they open Whiteboard/);
  assert.match(shareSteps(pt)[2], /^3\. Elas aparecem aqui/);
});

test('a row shows the email, with a share hint when the person has not opened Whiteboard', () => {
  assert.equal(personLine(t, { joined: true, email: 'ana@x.com' }), 'ana@x.com');
  assert.equal(personLine(t, { joined: false, email: 'cy@x.com' }), 'cy@x.com · Share Whiteboard with them in Pana if you haven\'t yet.');
});

test('each person\'s Groups, by name, from list_people\'s Group ids', () => {
  const groups = [{ id: 'g1', name: 'Design' }, { id: 'g2', name: 'client X' }];
  const people = [{ id: 'bo', groups: ['g1', 'g2'] }, { id: 'cy', groups: [] }, { id: 'di', groups: ['gone'] }];
  assert.deepEqual(groupsByPerson(people, groups), { bo: ['client X', 'Design'] });
  // Without `groups` on the person, the Groups' people say it.
  assert.deepEqual(groupsByPerson([{ id: 'bo' }], [{ id: 'g1', name: 'Ops', people: [{ id: 'bo' }] }]), { bo: ['Ops'] });
});

test('removing a person asks first, with the new text in three languages', () => {
  assert.equal(t('people.removeTitle', { name: 'Cy' }), 'Remove Cy from Whiteboard?');
  assert.match(t('people.removeOwns', { b: 2 }), /you become their Owner/);
  assert.match(es('people.removeOwns', { b: 2 }), /pasas a ser su propietario/);
  assert.match(pt('people.removeOwns', { b: 2 }), /você passa a ser o proprietário/);
  assert.equal(t('people.nowAdmin', { name: 'Cy' }), 'Cy is now an Admin.');
});

test('set_admin sends the person id and a boolean; set_person no manager mark', async () => {
  const sent = [];
  const trick = {
    query: async (name, input) => { sent.push([name, input]); return { ok: true }; },
    sendEvent: async (name, input) => { sent.push([name, input]); return { ok: true, person: {} }; },
  };
  const api = makeApi(trick, { log: {} });
  await api.setAdmin('p1', 1);
  await api.setAdmin('p1', false);
  await api.setPerson('p1', 'Ana');
  await api.removePerson('p1');
  assert.deepEqual(sent, [['set_admin', { person_id: 'p1', admin: true }], ['set_admin', { person_id: 'p1', admin: false }],
    ['set_person', { person_id: 'p1', display_name: 'Ana', manager: false }], ['remove_person', { person_id: 'p1' }]]);
});
