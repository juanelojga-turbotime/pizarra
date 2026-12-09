// Several admins (issue #122): the People row's menu, the sharing steps for the
// Host owner and for another admin, and the call that marks an admin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { makeApi } from '../../gui/api.js';
import { personMenuItems, shareSteps } from '../../gui/ui/people.js';

const t = makeT('en');
const es = makeT('es');
const values = (items) => items.map((i) => i.value);

test('a person who is not an admin can be made one', () => {
  assert.deepEqual(values(personMenuItems(t, { id: 'a', admin: false })), ['rename', 'admin', 'remove']);
  assert.equal(personMenuItems(t, { id: 'a' })[1].label, 'Make admin');
  assert.equal(personMenuItems(es, { id: 'a' })[1].label, 'Hacer admin');
});

test('an admin can be unmarked, and removed', () => {
  const items = personMenuItems(t, { id: 'a', admin: true });
  assert.deepEqual(values(items), ['rename', 'unadmin', 'remove']);
  assert.equal(items[1].label, 'Remove admin');
  assert.equal(items[2].destructive, true);
});

test('only the Host owner is told to share in Pana; another admin asks them', () => {
  const host = shareSteps(t, true, 'Juan');
  assert.equal(host.length, 3);
  assert.match(host[1], /share button/);
  const other = shareSteps(t, false, 'Juan');
  assert.equal(other.length, 2);
  assert.equal(other[0], 'Ask Juan to connect with them in Pana and share Whiteboard with them.');
  assert.match(shareSteps(t, false, '')[0], /^Ask the Host owner/);
  assert.match(shareSteps(es, false, 'Juan')[0], /^Pídele a Juan/);
});

test('the Host owner badges read in both languages', () => {
  assert.equal(t('people.hostOwnerYou'), 'Host owner · you');
  assert.equal(es('people.hostOwner'), 'Propietario del host');
  assert.equal(t('people.nowAdmin', { name: 'Cy' }), 'Cy is now an admin.');
});

test('set_admin sends the person id and a boolean', async () => {
  const sent = [];
  const trick = {
    query: async (name, input) => { sent.push([name, input]); return { ok: true }; },
    sendEvent: async (name, input) => { sent.push([name, input]); return { ok: true, person: {} }; },
  };
  const api = makeApi(trick, { log: {} });
  await api.setAdmin('p1', 1);
  await api.setAdmin('p1', false);
  assert.deepEqual(sent, [['set_admin', { person_id: 'p1', admin: true }], ['set_admin', { person_id: 'p1', admin: false }]]);
});
