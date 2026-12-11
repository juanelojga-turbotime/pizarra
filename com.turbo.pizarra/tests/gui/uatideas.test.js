// Step 17b: the UAT ideas that make people, access and Groups clearer
// (issue #185; whiteboard-frontend.md, section 15).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { addedMessage, groupPeopleShown, groupPersonLine } from '../../gui/ui/members.js';
import { cardMenuItems } from '../../gui/ui/list.js';
import { removeText } from '../../gui/ui/people.js';
import { addLabel, boardCount, groupCountLine } from '../../gui/ui/groups.js';

const en = makeT('en');
const es = makeT('es');
const pt = makeT('pt');
const ED = 'E'.repeat(16);
const GUS = 'G'.repeat(16);
const NEW = 'N'.repeat(16);

const data = {
  me: 'admin',
  members: [
    { host: true, owner: true, id: null, display_name: 'Juan', role: 'host', joined: true },
    { host: false, owner: false, id: ED, display_name: 'Ed', role: 'viewer', joined: true },
  ],
  group: { id: 'g1', name: 'Design', role: 'editor', people: [
    { id: ED, display_name: 'Ed', joined: true, own_row: true },
    { id: GUS, display_name: 'Gus', joined: false, own_row: false },
  ] },
};

test('1. a Group member with an own row stays in the Group list, with "own row: …"', () => {
  const [ed, gus] = groupPeopleShown(data);
  assert.equal(groupPersonLine(en, ed, 'editor'), 'own row: can view');
  assert.equal(groupPersonLine(en, gus, 'editor'), "can edit · Hasn't opened Whiteboard");
  assert.equal(groupPersonLine(es, ed, 'editor'), 'fila propia: puede ver');
  assert.equal(groupPersonLine(pt, ed, 'editor'), 'linha própria: pode ver');
});

test('1. adding a person in the board\'s Group says their own Role replaces the Group\'s', () => {
  assert.equal(addedMessage(en, data, { id: GUS }, 'Gus'), "Gus was added. Their own Role replaces the Group's.");
  assert.equal(addedMessage(en, data, { id: NEW }, 'Nia'), 'Nia was added.');
  assert.equal(addedMessage(en, { ...data, group: null }, { id: GUS }, 'Gus'), 'Gus was added.');
  assert.equal(addedMessage(en, data, { key: 'abc', fromCircle: true }, 'Cy'), 'Cy was added.');
});

test('3. "Remove from Whiteboard" says how many boards move to the Host', () => {
  assert.match(removeText(en, { owned: 3 }), /They own 3 boards; you become their Owner\./);
  assert.match(removeText(en, { owned: 1 }), /They own 1 board; you become its Owner\./);
  assert.match(removeText(en, { owned: 0 }), /They own no boards\. To stop/);
  assert.match(removeText(en, {}), /They own no boards\./);
  assert.match(removeText(es, { owned: 2 }), /Es propietario de 2 tableros/);
  assert.match(removeText(pt, { owned: 2 }), /É proprietário de 2 quadros/);
  for (const t of [en, es, pt]) assert.doesNotMatch(removeText(t, { owned: 2 }), /\{/);
});

test('4. each Group says how many people and boards it has', () => {
  assert.equal(groupCountLine(en, { count: 2, boards: 4 }), '2 people · 4 boards');
  assert.equal(groupCountLine(en, { count: 1, boards: 1 }), '1 person · 1 board');
  assert.equal(groupCountLine(en, { people: [{}, {}, {}] }), '3 people · no boards');
  assert.equal(groupCountLine(es, { count: 2, boards: 4 }), '2 personas · 4 tableros');
  assert.equal(groupCountLine(pt, { count: 2, boards: 4 }), '2 pessoas · 4 quadros');
  assert.equal(boardCount(en, 0), 'no boards');
});

test('5. "Who has access" in the card menu for the Owner, the Host and Admins, never on a phone', () => {
  for (const role of ['owner', 'host', 'admin']) {
    const item = cardMenuItems(en, { role }).find((i) => i.value === 'access');
    assert.equal(item?.label, 'Who has access', role);
    assert.deepEqual(cardMenuItems(en, { role }, { phone: true }), [], `${role} on a phone`);
  }
  for (const role of ['editor', 'viewer']) {
    assert.equal(cardMenuItems(en, { role }).some((i) => i.value === 'access'), false, role);
  }
  assert.equal(cardMenuItems(es, { role: 'owner' }).find((i) => i.value === 'access').label, 'Quién tiene acceso');
});

test('6. "Add people" says how many are ticked; plain "Add" at zero', () => {
  assert.equal(addLabel(en, 0), 'Add');
  assert.equal(addLabel(en, 2), 'Add 2');
  assert.equal(addLabel(es, 2), 'Añadir 2');
  assert.equal(addLabel(pt, 1), 'Adicionar 1');
});
