// Asking for access (issue #81; it replaced #66's "Ask to make boards"): a
// person in no Group reads whom to ask, asks once with an optional note and gets
// a ready message to copy; the admin and every Group manager see the request in
// People.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { makeApi } from '../../gui/api.js';
import { accessState, accessTexts, noteCount } from '../../gui/ui/access.js';
import { listActions } from '../../gui/ui/list.js';
import { addTargets, askingFirst } from '../../gui/ui/people.js';
import { MAX_ACCESS_NOTE } from '../../gui/limits.js';

const en = makeT('en');
const es = makeT('es');
const guest = { is_admin: false, is_manager: false, groups: [], boards: [], admin_name: 'Juan', access_requested: false };
const design = { id: 'g1', name: 'Design', manager: true };
const ops = { id: 'g2', name: 'Ops', manager: false };

test('a person in no Group with no boards gets the message and may ask', () => {
  assert.deepEqual(accessState(guest), { mode: 'empty', sent: false, canAsk: true, phone: false });
});

test('a person in no Group who has boards gets it as a Banner above them', () => {
  assert.equal(accessState({ ...guest, boards: [{ id: 'b' }] }).mode, 'banner');
});

test('the admin and anyone in a Group never get it: they see the normal list', () => {
  assert.equal(accessState({ ...guest, is_admin: true }), null);
  assert.equal(accessState({ ...guest, groups: [ops] }), null);
  assert.equal(accessState({ ...guest, groups: [design], boards: [] }), null, 'a Group member with no boards sees the empty-board hint');
});

test('after asking, the button cannot be pressed again; a phone never offers it', () => {
  const sent = accessState({ ...guest, access_requested: true });
  assert.equal(sent.sent, true);
  assert.equal(sent.canAsk, false);
  assert.equal(accessState(guest, { phone: true }).canAsk, false);
});

test('the texts name the admin, in English and Spanish', () => {
  const a = accessTexts(en, guest);
  assert.equal(a.title, "You don't have access to any boards yet.");
  assert.equal(a.body, 'Ask Juan or a Group manager to add you.');
  assert.equal(a.sent, 'Request sent to Juan and the Group managers.');
  assert.equal(a.copy, "Hi Juan, I've opened Whiteboard. Can you add me to a Group so I can see and create boards?");
  const b = accessTexts(es, guest);
  assert.equal(b.body, 'Pide a Juan o a un responsable de grupo que te añada.');
  assert.equal(b.copy, 'Hola, Juan: he abierto Whiteboard. ¿Puedes añadirme a un grupo para que pueda ver y crear tableros?');
});

test('with no admin name yet, the texts say "your admin"', () => {
  for (const name of [null, '']) {
    const a = accessTexts(en, { ...guest, admin_name: name });
    assert.equal(a.body, 'Ask your admin or a Group manager to add you.');
    assert.equal(a.sent, 'Request sent to your admin and the Group managers.');
    assert.match(a.copy, /as our admin/);
    assert.doesNotMatch(a.copy, /\{admin\}/);
    const b = accessTexts(es, { ...guest, admin_name: name });
    assert.equal(b.body, 'Pide a tu administrador o a un responsable de grupo que te añada.');
    assert.match(b.copy, /Como administrador/);
  }
});

test('the note counter shows only near the limit', () => {
  assert.equal(MAX_ACCESS_NOTE, 200);
  assert.equal(noteCount(en, 'Client X'), '');
  assert.equal(noteCount(en, 'x'.repeat(170)), '170 of 200');
  assert.equal(noteCount(es, 'x'.repeat(200)), '200 de 200');
});

test('People shows for the admin and every Group manager, not for members or the phone', () => {
  assert.equal(listActions({ ...guest, is_admin: true, is_manager: true }).people, true);
  assert.equal(listActions({ ...guest, is_manager: true, groups: [design] }).people, true);
  assert.equal(listActions({ ...guest, is_manager: true, groups: [ops] }).people, false);
  assert.equal(listActions(guest).people, false);
  assert.equal(listActions({ ...guest, groups: [design] }, { phone: true }).people, false);
});

test('People lists the requests only, oldest first', () => {
  const people = [{ id: 'a', access_requested_at: null }, { id: 'b', access_requested_at: 20 }, { id: 'c' },
    { id: 'd', access_requested_at: 10 }];
  assert.deepEqual(askingFirst(people).map((p) => p.id), ['d', 'b']);
  assert.deepEqual(askingFirst(undefined), []);
});

test('"Add to Group" goes straight to the one Group, or offers a menu, or nothing', () => {
  assert.equal(addTargets([], true).kind, 'none');
  assert.equal(addTargets([ops], false).kind, 'none', 'a Group manager adds only to the Groups they manage');
  const one = addTargets([design, ops], false);
  assert.deepEqual([one.kind, one.groups.map((g) => g.id)], ['one', ['g1']]);
  const menu = addTargets([ops, design], true);
  assert.deepEqual([menu.kind, menu.groups.map((g) => g.name)], ['menu', ['Design', 'Ops']]);
});

test('the request calls send what the manifest declares', async () => {
  const calls = [];
  const trick = { sendEvent: (name, input) => { calls.push([name, input]); return Promise.resolve({ ok: true }); } };
  const api = makeApi(trick, { log: { info() {}, error() {} } });
  await api.requestAccess('Client X');
  await api.requestAccess();
  await api.dismissAccessRequest('PanaAnaAAAAAAAAA');
  assert.deepEqual(calls, [['request_access', { note: 'Client X' }], ['request_access', { note: '' }],
    ['dismiss_access_request', { person_id: 'PanaAnaAAAAAAAAA' }]]);
});
