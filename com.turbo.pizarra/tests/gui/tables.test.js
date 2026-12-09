// Tables (step 7): the `table` change applied here as the server applies it,
// cells merged per cell (in the store and in the queue), Tab's order, the
// geometry of rows and columns, and the handles beside a selected table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newTable, tableAction, mergeCells, nextCell, firstCell, insertChange, deleteChange, canInsert, canDelete, cellKey, colWidth,
} from '../../gui/tools/table.js';
import { tableGeometry, tableSize, cellAt, rowNeed, tableChrome, chromeAt, plusHover } from '../../gui/canvas/draw/table.js';
import { makeLayoutCache } from '../../gui/text/layout.js';
import { makeStore } from '../../gui/store.js';
import { TABLE_COL_W, TABLE_ROW_H, TABLE_PAD, MAX_TABLE_ROWS, STRIP_PX, STRIP_GAP_PX, TABLE_PLUS_R, TABLE_PLUS_HIT_PX } from '../../gui/limits.js';

const text = (s) => ({ s, marks: [] });
const table = (fields = {}) => ({
  id: 't1', type: 'table', x: 0, y: 0, w: 320, h: 72, z: 'a0', locked: false,
  row_ids: ['r1', 'r2'], col_ids: ['c1', 'c2'], col_widths: {}, cells: { 'r1:c1': text('Name') }, ...fields,
});
const tokens = { font: 'Inter' };
// Every letter is 10 wide, so a 160 column (144 inside the padding) holds 14 letters a line.
const layout = makeLayoutCache(() => (s) => s.length * 10);
const fakeStore = { zRange: () => ({ top: null, bottom: null }) };

test('a new table is centred on the click, with fresh ids and the default size', () => {
  const el = newTable(fakeStore, 500, 300, 2, 4);
  assert.equal(el.type, 'table');
  assert.equal(el.row_ids.length, 2);
  assert.equal(el.col_ids.length, 4);
  assert.equal(new Set([...el.row_ids, ...el.col_ids]).size, 6);
  assert.equal(el.w, 4 * TABLE_COL_W);
  assert.equal(el.h, 2 * TABLE_ROW_H);
  assert.equal(el.x, 500 - el.w / 2);
  assert.deepEqual(newTable(fakeStore, 0, 0, 999, 0).row_ids.length, MAX_TABLE_ROWS);
  assert.deepEqual(newTable(fakeStore, 0, 0, 2, 0).col_ids.length, 1);
});

test('two rows added at the same spot both survive, in either order', () => {
  const a = { op: 'table', id: 't1', action: 'insert_row', target: 'ra', after: 'r1' };
  const b = { op: 'table', id: 't1', action: 'insert_row', target: 'rb', after: 'r1' };
  assert.deepEqual(tableAction(tableAction(table(), a), b).row_ids, ['r1', 'rb', 'ra', 'r2']);
  assert.deepEqual(tableAction(tableAction(table(), b), a).row_ids, ['r1', 'ra', 'rb', 'r2']);
});

test('table actions match the server: retries, the start, a gone neighbour, delete, move', () => {
  const ins = { action: 'insert_col', target: 'c9', after: 'c1' };
  const once = tableAction(table(), ins);
  assert.deepEqual(once.col_ids, ['c1', 'c9', 'c2']);
  assert.equal(tableAction(once, ins), once, 'a retried insert changes nothing');
  assert.deepEqual(tableAction(table(), { action: 'insert_row', target: 'r0', after: null }).row_ids, ['r0', 'r1', 'r2']);
  assert.deepEqual(tableAction(table(), { action: 'insert_row', target: 'r9', after: 'gone' }).row_ids, ['r1', 'r2', 'r9']);
  const wide = table({ col_widths: { c1: 200, c2: 90 }, cells: { 'r1:c1': text('a'), 'r1:c2': text('b'), 'r2:c2': text('c') } });
  const noCol = tableAction(wide, { action: 'delete_col', target: 'c2' });
  assert.deepEqual(noCol.col_ids, ['c1']);
  assert.deepEqual(noCol.col_widths, { c1: 200 });
  assert.deepEqual(Object.keys(noCol.cells), ['r1:c1']);
  assert.equal(tableAction(noCol, { action: 'delete_col', target: 'c1' }), noCol, 'never the last column');
  assert.equal(tableAction(noCol, { action: 'delete_col', target: 'c2' }), noCol, 'a retried delete');
  assert.deepEqual(tableAction(table(), { action: 'move_row', target: 'r2', after: null }).row_ids, ['r2', 'r1']);
  const el = table();
  assert.equal(tableAction(el, { action: 'move_row', target: 'gone', after: null }), el);
});

test('cells merge per cell; null or empty clears; a gone row is dropped', () => {
  const el = table();
  assert.deepEqual(mergeCells(el, { 'r2:c2': text('Done') }), { 'r1:c1': text('Name'), 'r2:c2': text('Done') });
  assert.deepEqual(mergeCells(el, { 'r1:c1': null }), {});
  assert.deepEqual(mergeCells(el, { 'r1:c1': text('') }), {});
  assert.deepEqual(mergeCells(el, { 'r9:c1': text('late') }), { 'r1:c1': text('Name') });
});

test('typing in two cells at once loses nothing in the store', () => {
  const store = makeStore();
  store.merge([{ ...table(), version: 1 }]);
  store.apply([{ op: 'set', id: 't1', fields: { cells: { 'r1:c2': text('mine') } } }]);
  // Someone else's cell arrives from the host while mine is still unsent.
  store.merge([{ ...table({ cells: { 'r1:c1': text('Name'), 'r2:c1': text('theirs') } }), version: 2 }]);
  assert.deepEqual(store.get('t1').cells, { 'r1:c1': text('Name'), 'r2:c1': text('theirs'), 'r1:c2': text('mine') });
});

test('the queue folds sets of the same cell, keeps different cells apart, and draws a row change at once', () => {
  const store = makeStore();
  store.merge([{ ...table(), version: 1 }]);
  store.apply([{ op: 'set', id: 't1', fields: { cells: { 'r1:c2': text('a') } } }]);
  store.apply([{ op: 'set', id: 't1', fields: { cells: { 'r1:c2': text('ab') }, h: 80 } }]);
  store.apply([{ op: 'set', id: 't1', fields: { cells: { 'r2:c2': text('b') } } }]);
  store.apply([{ op: 'table', id: 't1', action: 'insert_row', target: 'r3', after: 'r2' }]);
  assert.deepEqual(store.get('t1').row_ids, ['r1', 'r2', 'r3']);
  assert.equal(store.get('t1').cells['r2:c2'].s, 'b');
  const batch = store.takeBatch(100, 1e6, (c) => JSON.stringify(c).length);
  assert.equal(batch.length, 3);
  assert.deepEqual(batch[0].fields, { cells: { 'r1:c2': text('ab') }, h: 80 });
  assert.deepEqual(batch[1].fields, { cells: { 'r2:c2': text('b') } });
  assert.equal(batch[2].op, 'table');
});

test('a set on a new, unsent table folds into its create, cells merged', () => {
  const store = makeStore();
  const el = table({ cells: {} });
  store.apply([{ op: 'create', el }]);
  store.apply([{ op: 'set', id: 't1', fields: { cells: { 'r1:c1': text('x'), 'r2:c2': null } } }]);
  const batch = store.takeBatch(100, 1e6, (c) => JSON.stringify(c).length);
  assert.equal(batch.length, 1);
  assert.deepEqual(batch[0].el.cells, { 'r1:c1': text('x') });
});

test('Tab walks the cells row by row; past the end there is none', () => {
  const el = table();
  assert.equal(firstCell(el), 'r1:c1');
  assert.equal(nextCell(el, 'r1:c1'), 'r1:c2');
  assert.equal(nextCell(el, 'r1:c2'), 'r2:c1');
  assert.equal(nextCell(el, 'r2:c2'), null);
  assert.equal(nextCell(el, 'r2:c1', true), 'r1:c2');
  assert.equal(nextCell(el, 'r1:c1', true), null);
});

test('insert and delete changes, within the limits', () => {
  const el = table();
  const c = insertChange(el, 'row', 'r1');
  assert.deepEqual({ ...c, target: 'x' }, { op: 'table', id: 't1', action: 'insert_row', target: 'x', after: 'r1' });
  assert.deepEqual(deleteChange(el, 'col', 'c2'), { op: 'table', id: 't1', action: 'delete_col', target: 'c2' });
  assert.ok(canInsert(el, 'row') && canDelete(el, 'row'));
  assert.ok(!canDelete(table({ row_ids: ['r1'] }), 'row'));
  assert.ok(!canInsert(table({ row_ids: Array.from({ length: MAX_TABLE_ROWS }, (_, i) => `r${i}`) }), 'row'));
});

test('columns take their widths; a row is as tall as its tallest cell', () => {
  const el = table({ col_widths: { c2: 100 }, cells: { 'r1:c1': text('a'.repeat(30)), 'r2:c2': text('b') } });
  const g = tableGeometry(el, layout, tokens);
  assert.deepEqual(g.cols.map((c) => [c.x, c.w]), [[0, TABLE_COL_W], [TABLE_COL_W, 100]]);
  assert.equal(colWidth(el, 'c1'), TABLE_COL_W);
  // 30 letters in 144 is three lines.
  assert.equal(g.rows[0].h, rowNeed(3));
  assert.ok(rowNeed(3) > TABLE_ROW_H);
  assert.equal(g.rows[1].h, TABLE_ROW_H);
  assert.equal(g.rows[1].y, rowNeed(3));
  assert.deepEqual(tableSize(el, layout, tokens), { w: TABLE_COL_W + 100, h: rowNeed(3) + TABLE_ROW_H });
  const cell = g.cell('r2:c2');
  assert.deepEqual([cell.frame.x, cell.frame.y, cell.frame.w], [TABLE_COL_W + TABLE_PAD, rowNeed(3) + TABLE_PAD, 100 - 2 * TABLE_PAD]);
  assert.equal(g.cell('r9:c1'), null);
  assert.deepEqual(cellAt(g, 170, rowNeed(3) + 5), { row: 'r2', col: 'c2', key: cellKey('r2', 'c2') });
  assert.equal(cellAt(g, -1, 5), null);
});

test('the handles beside a selected table: bars, column lines and the shown plus', () => {
  const g = tableGeometry(table(), layout, tokens);
  const cam = { x: -100, y: -100, zoom: 1 };
  const ch = tableChrome(g, cam);
  assert.equal(ch.x0, 100);
  assert.equal(ch.top, 100 - STRIP_GAP_PX - STRIP_PX);
  const barY = ch.top + STRIP_PX / 2;
  assert.deepEqual(chromeAt(ch, 140, barY), { type: 'bar', kind: 'col', id: 'c1' });
  assert.deepEqual(chromeAt(ch, ch.left + 2, 150), { type: 'bar', kind: 'row', id: 'r2' });
  // The line between the two columns, in the handles or in the table.
  assert.deepEqual(chromeAt(ch, 100 + TABLE_COL_W + 2, barY), { type: 'edge', col: 'c1' });
  assert.deepEqual(chromeAt(ch, 100 + TABLE_COL_W - 3, 150), { type: 'edge', col: 'c1' });
  // The plus over the nearest column line, only where it shows.
  const hover = plusHover(ch, 100 + TABLE_COL_W + 10, ch.colPlusY);
  assert.deepEqual(hover, { kind: 'col', after: 'c1' });
  assert.deepEqual(chromeAt(ch, 100 + TABLE_COL_W, ch.colPlusY), { type: 'plus', kind: 'col', after: 'c1' });
  assert.deepEqual(plusHover(ch, ch.rowPlusX, 100), { kind: 'row', after: null });
  assert.equal(plusHover(ch, 600, 600), null);
  assert.equal(chromeAt(ch, 150, 150), null, 'a cell is not a handle');
  assert.ok(ch.colPlusY + TABLE_PLUS_R < ch.top + 1);
});

test('the table pluses are big enough to hit and show all the way down to the table (issue #43)', () => {
  const g = tableGeometry(table(), layout, tokens);
  const ch = tableChrome(g, { x: -100, y: -100, zoom: 1 });
  assert.ok(TABLE_PLUS_R >= 11, 'as big as the quick-add pluses');
  // In the gap between the handles and the table, the plus still shows.
  assert.deepEqual(plusHover(ch, 100 + TABLE_COL_W + 3, ch.y0 - 1), { kind: 'col', after: 'c1' });
  assert.deepEqual(plusHover(ch, ch.x0 - 1, 100 + 3), { kind: 'row', after: null });
  // A click just outside the drawn circle still reaches it.
  const near = TABLE_PLUS_R + TABLE_PLUS_HIT_PX - 1;
  assert.deepEqual(chromeAt(ch, 100 + TABLE_COL_W + near, ch.colPlusY), { type: 'plus', kind: 'col', after: 'c1' });
  assert.deepEqual(chromeAt(ch, ch.rowPlusX, 100 - near), { type: 'plus', kind: 'row', after: null });
  // The table itself is not part of the band.
  assert.equal(plusHover(ch, 150, ch.y0 + 1), null);
});
