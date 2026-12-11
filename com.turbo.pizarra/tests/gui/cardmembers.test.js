// Board cards 1/6 (issue #115): the Member row on each board card and the card
// link's label (whiteboard-frontend.md, section 15). No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { cardLabel, memberRow, namesList } from '../../gui/ui/list.js';
import { tintOf } from '../../gui/presence.js';

const en = makeT('en');
const es = makeT('es');
const pt = makeT('pt');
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
  assert.deepEqual(row.more, { text: '+2' });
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

// Board list grid 1/5 (issue #172): one tooltip on the whole avatar row.
test('row tooltip: "Shared with" one, three, and past three names, "and N more"', () => {
  assert.equal(memberRow(en, people('Ana')).tip, 'Shared with Ana');
  assert.equal(memberRow(en, people('Ana', 'Ben')).tip, 'Shared with Ana and Ben');
  assert.equal(memberRow(en, people('Ana', 'Dana', 'Ben')).tip, 'Shared with Ana, Dana and Ben');
  assert.equal(memberRow(en, people('Ana', 'Dana', 'Ben', 'Cy', 'Eve', 'Fay', 'Gus')).tip,
    'Shared with Ana, Dana, Ben and 4 more');
  const many = Array.from({ length: 100 }, (_, i) => ({ name: `P${i}`, color: 'blue' }));
  assert.equal(memberRow(en, many).tip, 'Shared with P0, P1, P2 and 97 more', 'short with many Members');
});

test('row tooltip: in Spanish and Portuguese', () => {
  assert.equal(memberRow(es, people('Ana')).tip, 'Compartido con Ana');
  assert.equal(memberRow(es, people('Ana', 'Dana', 'Ben')).tip, 'Compartido con Ana, Dana y Ben');
  assert.equal(memberRow(es, people('Ana', 'Dana', 'Ben', 'Cy')).tip, 'Compartido con Ana, Dana, Ben y 1 más');
  assert.equal(memberRow(pt, people('Ana')).tip, 'Compartilhado com Ana');
  assert.equal(memberRow(pt, people('Ana', 'Dana', 'Ben')).tip, 'Compartilhado com Ana, Dana e Ben');
  assert.equal(memberRow(pt, people('Ana', 'Dana', 'Ben', 'Cy', 'Eve')).tip, 'Compartilhado com Ana, Dana, Ben e mais 2');
});

test('names list: the same words as the card label', () => {
  assert.equal(namesList(en, ['Ana']), 'Ana');
  assert.equal(namesList(en, ['Ana', 'Ben', 'Cy', 'Dee']), 'Ana, Ben, Cy and 1 more');
  assert.equal(memberRow(en, people('Ana', 'Ben')).tip, `Shared with ${namesList(en, ['Ana', 'Ben'])}`);
});

test('row: the avatars stay the other Members in the order given, no per-avatar names', () => {
  const row = memberRow(en, people('Owen', 'Eda', 'Vic', 'Val'));
  assert.deepEqual(row.avatars.map((a) => a.name), ['Owen', 'Eda', 'Vic']);
  assert.deepEqual(Object.keys(row).sort(), ['avatars', 'more', 'tip']);
});

test('a Group tooltip is a compact "Juan +5", never a long list', async () => {
  const { compactNames } = await import('../../gui/ui/list.js');
  const { makeT } = await import('../../gui/i18n.js');
  const t = makeT('en');
  assert.equal(compactNames(t, ['Juan', 'A', 'B', 'C', 'D', 'E']), 'Juan +5');
  assert.equal(compactNames(t, ['Juan']), 'Juan');
  assert.equal(compactNames(t, []), '');
});
