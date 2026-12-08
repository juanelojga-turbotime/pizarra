// The members picker (pizarra-frontend.md, section 15): people are found by
// name and named by their person id; the email plays no part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidates, fold, pickMessage } from '../../gui/ui/members.js';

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
