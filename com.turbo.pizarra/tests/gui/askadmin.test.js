// The board list tells a guest who cannot make boards whom to ask, and lets
// them ask; People shows the requests to the admin (issue #66).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { askAdminHint, canAskAdmin } from '../../gui/ui/list.js';
import { askingFirst } from '../../gui/ui/people.js';
import { makeApi } from '../../gui/api.js';

const guest = { is_admin: false, is_manager: false, admin_name: 'Juan' };

test('a guest who is not a manager is told to ask the admin, by name', () => {
  assert.equal(askAdminHint(makeT('en'), guest), 'Want to make boards? Ask Juan to add you to a Group.');
  assert.equal(askAdminHint(makeT('es'), guest), '¿Quieres crear pizarras? Pide a Juan que te añada a un grupo.');
});

test('with no admin name yet, the hint says "your admin"', () => {
  for (const name of [null, '']) {
    assert.equal(askAdminHint(makeT('en'), { ...guest, admin_name: name }),
      'Want to make boards? Ask your admin to add you to a Group.');
    assert.equal(askAdminHint(makeT('es'), { ...guest, admin_name: name }),
      '¿Quieres crear pizarras? Pide a tu admin que te añada a un grupo.');
  }
});

test('the admin and managers get no hint', () => {
  const t = makeT('en');
  assert.equal(askAdminHint(t, { ...guest, is_manager: true }), null);
  assert.equal(askAdminHint(t, { ...guest, is_admin: true, is_manager: true }), null);
});

test('a guest who asked reads that the admin will see it, and is not offered the button again', () => {
  const asked = { ...guest, manager_requested: true };
  assert.equal(askAdminHint(makeT('en'), asked), 'You asked Juan to add you to a Group. They will see it in People.');
  assert.equal(askAdminHint(makeT('es'), { ...asked, admin_name: null }),
    'Pediste a tu admin que te añada a un grupo. Lo verá en Personas.');
  assert.equal(canAskAdmin(asked), false);
});

test('"Ask to make boards" is offered to a guest who has not asked, on a computer only', () => {
  assert.equal(canAskAdmin(guest), true);
  assert.equal(canAskAdmin(guest, { phone: true }), false);
  assert.equal(canAskAdmin({ ...guest, is_manager: true }), false);
  assert.equal(canAskAdmin({ ...guest, is_admin: true, is_manager: true }), false);
});

test('People lists the requests first, oldest first', () => {
  const people = [{ id: 'a' }, { id: 'b', manager_requested_at: 20 }, { id: 'c' }, { id: 'd', manager_requested_at: 10 }];
  assert.deepEqual(askingFirst(people).map((p) => p.id), ['d', 'b', 'a', 'c']);
});

test('the request calls send what the manifest declares', async () => {
  const calls = [];
  const trick = { sendEvent: (name, input) => { calls.push([name, input]); return Promise.resolve({ ok: true }); } };
  const api = makeApi(trick, { log: { info() {}, error() {} } });
  await api.requestManager();
  await api.dismissManagerRequest('PanaAnaAAAAAAAAA');
  assert.deepEqual(calls, [['request_manager', {}], ['dismiss_manager_request', { person_id: 'PanaAnaAAAAAAAAA' }]]);
});
