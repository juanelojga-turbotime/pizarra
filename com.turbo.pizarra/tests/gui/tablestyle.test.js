// Table text size and cell colours (Juan's FigJam review, 10 Dec 2026): the
// style merges as on the server, row heights follow the text size, a deleted
// row takes its styles, the colours read on their fill, and the options bar
// acts on a row, a column, the last edited cell or the whole table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeCellStyles, tableAction, styleTargets, sharedStyle, cellKey } from '../../gui/tools/table.js';
import { tableGeometry, rowNeed, cellInk, cellFill, cellSize } from '../../gui/canvas/draw/table.js';
import { tableScope, colorEntries } from '../../gui/ui/options.js';
import { makeLayoutCache } from '../../gui/text/layout.js';
import { makeStore } from '../../gui/store.js';
import { TABLE_FONT } from '../../gui/limits.js';
import en from '../../gui/strings/en.js';
import es from '../../gui/strings/es.js';
import pt from '../../gui/strings/pt.js';

const tokens = { font: 'Inter', text: 'rgb(0, 0, 0)', surface: 'rgb(255, 255, 255)', secondary: 'rgb(240, 240, 240)',
  tints: { red: 'rgba(255, 0, 0, 0.2)' }, onTints: { red: 'rgb(90, 0, 0)' } };
const layout = makeLayoutCache(() => (s) => s.length * 10);
const table = (more = {}) => ({ id: 't1', type: 'table', x: 0, y: 0, w: 320, h: 72, z: 'a0', locked: false,
  row_ids: ['r1', 'r2'], col_ids: ['c1', 'c2'], col_widths: {}, cells: { 'r1:c1': { s: 'Head', marks: [] } }, ...more });

test('cell styles merge per cell and per key, and clear', () => {
  const el = table({ cell_styles: { 'r1:c1': { fill: 'ink', color: 'paper' } } });
  assert.deepEqual(mergeCellStyles(el, { 'r1:c1': { size: 24 }, 'r2:c2': { fill: 'red' }, 'r9:c1': { fill: 'red' } }),
    { 'r1:c1': { fill: 'ink', color: 'paper', size: 24 }, 'r2:c2': { fill: 'red' } });
  assert.deepEqual(mergeCellStyles(el, { 'r1:c1': { fill: 'none', color: null } }), {});
  assert.deepEqual(mergeCellStyles(el, { 'r1:c1': null }), {});
});

test('the store applies a style set and font_size null', () => {
  const store = makeStore();
  store.replaceAll([{ ...table({ font_size: 18 }), version: 1, deleted: false }]);
  store.apply([{ op: 'set', id: 't1', fields: { font_size: null, cell_styles: { 'r1:c2': { fill: 'ink' } } } }]);
  const got = store.get('t1');
  assert.equal(got.font_size, undefined);
  assert.deepEqual(got.cell_styles, { 'r1:c2': { fill: 'ink' } });
});

test('deleting a row drops its styles', () => {
  const el = table({ cell_styles: { 'r1:c1': { fill: 'ink' }, 'r2:c1': { fill: 'red' } } });
  const out = tableAction(el, { op: 'table', id: 't1', action: 'delete_row', target: 'r1' });
  assert.deepEqual(out.cell_styles, { 'r2:c1': { fill: 'red' } });
});

test('rows grow with the text size of the table and of a cell', () => {
  const big = tableGeometry(table({ font_size: 32 }), layout, tokens);
  assert.equal(big.rows[1].h, rowNeed(1, 32));
  assert.ok(rowNeed(1, 32) > rowNeed(1, TABLE_FONT));
  const one = table({ cell_styles: { 'r2:c2': { size: 24 } } });
  const g = tableGeometry(one, layout, tokens);
  assert.equal(g.rows[0].h, rowNeed(1, TABLE_FONT));
  assert.equal(g.rows[1].h, rowNeed(1, 24));
  assert.equal(g.cell('r2:c2').frame.size, 24);
  assert.equal(cellSize(table({ font_size: 18 }), 'r1:c1'), 18);
});

test('a dark cell gets light text unless it says otherwise', () => {
  assert.equal(cellFill({ fill: 'ink' }, tokens), tokens.text);
  assert.equal(cellInk({ fill: 'ink' }, tokens), tokens.surface);
  assert.equal(cellInk({ fill: 'red' }, tokens), tokens.onTints.red);
  assert.equal(cellInk({ fill: 'ink', color: 'red' }, tokens), 'rgba(255, 0, 0, 1)');
  assert.equal(cellInk(null, tokens), tokens.text);
  assert.equal(cellFill(null, tokens), null);
});

test('the controls act on a row, a column, the edited cell or the table', () => {
  const el = table({ cell_styles: { 'r1:c1': { fill: 'ink' }, 'r1:c2': { fill: 'ink' } } });
  assert.deepEqual(tableScope(el, { kind: 'row', id: 'r1' }).keys, ['r1:c1', 'r1:c2']);
  assert.deepEqual(tableScope(el, { kind: 'col', id: 'c2' }).keys, ['r1:c2', 'r2:c2']);
  assert.deepEqual(tableScope(el, null, 'r2:c1'), { kind: 'cell', keys: ['r2:c1'] });
  assert.equal(tableScope(el, null, 'gone:c1').kind, 'table');
  assert.equal(styleTargets(el).length, 4);
  assert.equal(sharedStyle(el, ['r1:c1', 'r1:c2'], 'fill', 'none'), 'ink');
  assert.equal(sharedStyle(el, styleTargets(el), 'fill', 'none'), null);
  assert.equal(cellKey('r1', 'c1'), 'r1:c1');
});

test('every colour and size has its name in EN, ES and PT', () => {
  for (const strings of [en, es, pt]) {
    const t = (k) => { assert.ok(strings[k], k); return strings[k]; };
    for (const kind of ['fill', 'color']) colorEntries(t, kind, null);
    for (const k of ['options.tableSize', 'cell.fillLabel', 'cell.colorLabel', 'cell.scope.table', 'cell.scope.row', 'cell.scope.col', 'cell.scope.cell',
      'tsize.12', 'tsize.14', 'tsize.18', 'tsize.24', 'tsize.32']) t(k);
  }
  assert.equal(colorEntries((k) => en[k], 'fill', 'ink')[1].label, `✓ ${en['cell.fill.ink']}`);
});
