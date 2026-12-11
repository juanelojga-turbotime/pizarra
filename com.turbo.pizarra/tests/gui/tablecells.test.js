// Selected cells in a table: ranges, TSV copy and paste (issue: per-cell editing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangeKeys, rangeBounds, stepCell, rangeTsv, parseTsv, pastePlan } from '../../gui/tools/table.js';
import { tableScope } from '../../gui/ui/options.js';
import { MAX_TABLE_COLS } from '../../gui/limits.js';

const T = () => ({ id: 't', type: 'table', row_ids: ['r1', 'r2'], col_ids: ['c1', 'c2'], cells: {
  'r1:c1': { s: 'a', marks: [] }, 'r1:c2': { s: 'b\tx', marks: [] }, 'r2:c1': { s: 'say "hi"', marks: [] } } });

test('a range from anchor to focus, either way round', () => {
  assert.deepEqual(rangeKeys(T(), 'r2:c2', 'r1:c1'), ['r1:c1', 'r1:c2', 'r2:c1', 'r2:c2']);
  assert.deepEqual(rangeBounds(T(), 'r1:c2'), { r0: 0, c0: 1, r1: 0, c1: 1 });
  assert.deepEqual(rangeKeys(T(), 'gone:c1'), []);
  assert.equal(stepCell(T(), 'r1:c1', 1, 5), 'r2:c2');
  assert.equal(stepCell(T(), 'r1:c1', -1, -1), 'r1:c1');
});

test('copy as TSV and read it back, quotes and tabs included', () => {
  const tsv = rangeTsv(T(), 'r1:c1', 'r2:c2');
  assert.equal(tsv, 'a\t"b\tx"\n"say ""hi"""\t');
  assert.deepEqual(parseTsv(tsv), [['a', 'b\tx'], ['say "hi"', '']]);
  assert.deepEqual(parseTsv('1\t2\r\n3\t"x\ny"\r\n'), [['1', '2'], ['3', 'x\ny']]);
});

test('paste grows the table from the anchor and fills a range with one value', () => {
  const p = pastePlan(T(), 'r2:c2', 'r2:c2', [['x', 'y'], ['z', 'w']]);
  assert.equal(p.changes.length, 2);
  assert.equal(p.el.row_ids.length, 3);
  assert.equal(p.el.col_ids.length, 3);
  assert.equal(p.cells['r2:c2'], 'x');
  assert.equal(Object.keys(p.cells).length, 4);
  assert.equal(p.anchor, 'r2:c2');
  const one = pastePlan(T(), 'r1:c1', 'r2:c2', [['k']]);
  assert.deepEqual(Object.values(one.cells), ['k', 'k', 'k', 'k']);
  assert.equal(one.changes.length, 0);
  const wide = pastePlan(T(), 'r1:c1', 'r1:c1', [Array(MAX_TABLE_COLS + 5).fill('v')]);
  assert.equal(wide.el.col_ids.length, MAX_TABLE_COLS);
});

test('the style controls act on every selected cell', () => {
  assert.deepEqual(tableScope(T(), null, ['r1:c1', 'r2:c1', 'gone:c1']), { kind: 'cell', keys: ['r1:c1', 'r2:c1'] });
});
