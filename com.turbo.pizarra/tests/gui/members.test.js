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
