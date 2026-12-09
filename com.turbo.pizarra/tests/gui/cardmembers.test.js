// Board cards 1/6 (issue #115): the Member row on each board card and the card
// link's label (whiteboard-frontend.md, section 15). No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { cardLabel, memberRow } from '../../gui/ui/list.js';
import { tintOf } from '../../gui/presence.js';

const en = makeT('en');
const es = makeT('es');
const people = (...names) => names.map((name) => ({ name, color: tintOf(name) }));

test('member row: no row for a board shared with nobody else', () => {
  assert.equal(memberRow(en, []), null);
  assert.equal(memberRow(en, undefined), null);
});

test('member row: up to three avatars, initial and colour, in the order given', () => {
  const row = memberRow(en, people('Mia', 'ana', 'Ben'));
  assert.deepEqual(row.avatars.map((a) => [a.initial, a.name, a.color]),
    [['M', 'Mia', tintOf('Mia')], ['A', 'ana', tintOf('ana')], ['B', 'Ben', tintOf('Ben')]]);
  assert.equal(row.more, null);
});

test('member row: "+N" past three, its tooltip names the rest', () => {
  const row = memberRow(en, people('Mia', 'Ana', 'Ben', 'Cy', 'Eve'));
  assert.equal(row.avatars.length, 3);
  assert.deepEqual(row.more, { text: '+2', names: 'Cy, Eve' });
  assert.equal(memberRow(en, people('A', 'B', 'C', 'D')).more.text, '+1');
});

test('member row: a person with no name yet', () => {
  const row = memberRow(es, [{ name: '', color: 'blue' }]);
  assert.deepEqual(row.avatars[0], { name: 'Alguien', color: 'blue', initial: 'A' });
});

test('card label: the name alone, then "shared with" the names, "and N more" past three', () => {
  const board = (...names) => ({ name: 'Q4 planning', members: people(...names) });
  assert.equal(cardLabel(en, { name: 'Q4 planning', members: [] }), 'Q4 planning');
  assert.equal(cardLabel(en, { name: 'Q4 planning' }), 'Q4 planning');
  assert.equal(cardLabel(en, board('Ana')), 'Q4 planning, shared with Ana');
  assert.equal(cardLabel(en, board('Ana', 'Luis')), 'Q4 planning, shared with Ana and Luis');
  assert.equal(cardLabel(en, board('Ana', 'Luis', 'Mia')), 'Q4 planning, shared with Ana, Luis and Mia');
  assert.equal(cardLabel(en, board('Ana', 'Luis', 'Mia', 'Ben', 'Cy')),
    'Q4 planning, shared with Ana, Luis, Mia and 2 more');
  assert.equal(cardLabel(es, board('Ana', 'Luis', 'Mia', 'Ben')),
    'Q4 planning, compartido con Ana, Luis, Mia y 1 más');
  assert.equal(cardLabel(es, board('Ana', 'Luis')), 'Q4 planning, compartido con Ana y Luis');
});
