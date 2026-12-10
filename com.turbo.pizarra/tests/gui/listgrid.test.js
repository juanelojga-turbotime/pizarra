// Board list grid 2/5 (issue #174): the placeholder's choice on a Board card
// and the card's strings (whiteboard-frontend.md, section 15). No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { placeholderText } from '../../gui/ui/list.js';
import { makeThumbCache, tileState } from '../../gui/thumbs.js';

const en = makeT('en');
const es = makeT('es');
const pt = makeT('pt');

test('placeholder: an empty board says "Empty board", in three languages', () => {
  const board = { id: 'A', element_count: 0, thumb_version: null };
  assert.equal(tileState(board, makeThumbCache()), 'empty');
  assert.equal(placeholderText(en, board), 'Empty board');
  assert.equal(placeholderText(es, board), 'Tablero vacío');
  assert.equal(placeholderText(pt, board), 'Quadro vazio');
});

test('placeholder: a board with Elements but no Thumbnail shows the icon alone', () => {
  const board = { id: 'B', element_count: 4, thumb_version: null };
  assert.equal(tileState(board, makeThumbCache()), 'empty');
  assert.equal(placeholderText(en, board), null);
});

test('placeholder: an unknown count is not called empty', () => {
  assert.equal(placeholderText(en, { id: 'C' }), null);
});

test('"Edited" starts the line, with a capital', () => {
  assert.equal(en('list.edited', { when: '2 hours ago' }), 'Edited 2 hours ago');
  assert.equal(es('list.edited', { when: 'hace 2 horas' }), 'Editado hace 2 horas');
  assert.equal(pt('list.edited', { when: 'há 2 horas' }), 'Editado há 2 horas');
});
