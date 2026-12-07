// The members picker (pizarra-frontend.md, section 15): people are found by
// name and named by their person id; the email plays no part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidates } from '../../gui/ui/members.js';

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
