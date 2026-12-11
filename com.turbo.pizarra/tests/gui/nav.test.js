import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardSearch, pickStart } from '../../gui/nav.js';
import { ago, initial, percent } from '../../gui/format.js';
import { boxOf } from '../../gui/ui/board.js';

const boards = [{ id: 'AAAAAAAAAAAAAAAA' }, { id: 'BBBBBBBBBBBBBBBB' }];

test('the start screen', () => {
  assert.deepEqual(pickStart({ probe: '1', board: 'AAAAAAAAAAAAAAAA' }, boards), { screen: 'probe' });
  assert.deepEqual(pickStart({}, boards), { screen: 'list' });
  assert.deepEqual(pickStart({ board: 'BBBBBBBBBBBBBBBB' }, boards), { screen: 'board', board: 'BBBBBBBBBBBBBBBB' });
});

test('a ?board= not in the caller\'s own list is never used', () => {
  assert.deepEqual(pickStart({ board: 'CCCCCCCCCCCCCCCC' }, boards), { screen: 'list', notice: 'list.notAvailable' });
  assert.deepEqual(pickStart({ board: '<script>' }, []), { screen: 'list', notice: 'list.notAvailable' });
});

test('a list that did not load keeps the ?board= link and gives no notice', () => {
  assert.deepEqual(pickStart({ board: 'AAAAAAAAAAAAAAAA' }, null), { screen: 'failed' });
  assert.deepEqual(pickStart({}, null), { screen: 'failed' });
  assert.deepEqual(pickStart({ probe: '1' }, null), { screen: 'probe' });
});

test('board addresses keep the other parameters', () => {
  assert.equal(boardSearch('?theme=dark&as=ana%40example.com', 'AAAAAAAAAAAAAAAA'), '?theme=dark&as=ana%40example.com&board=AAAAAAAAAAAAAAAA');
  assert.equal(boardSearch('?theme=dark&board=AAAAAAAAAAAAAAAA', null), '?theme=dark');
  assert.equal(boardSearch('', null), '?');
});

test('times, percentages and initials', () => {
  const now = 1_800_000_000_000;
  assert.equal(ago(now / 1000 - 10, 'en', now), 'now');
  assert.equal(ago(now / 1000 - 300, 'en', now), '5 minutes ago');
  assert.equal(ago(now / 1000 - 86400, 'en', now), 'yesterday');
  assert.equal(ago(now / 1000 - 86400, 'es', now), 'ayer');
  assert.match(ago(now / 1000 - 30 * 86400, 'en', now), /\d/);
  assert.equal(percent(0.75, 'en'), '75%');
  // One initial everywhere (issue #184, bug 5).
  assert.equal(initial('Ana Thomas'), 'A');
  assert.equal(initial('maría Castro'), 'M');
  assert.equal(initial('ana@example.com'), 'A');
  assert.equal(initial('  '), '?');
  assert.equal(initial(''), '?');
  assert.equal(initial('Ñandú'), 'Ñ');
  assert.equal(initial('@camila'), 'C');
  assert.equal(initial('(Juan)'), 'J');
});

test('element boxes', () => {
  assert.deepEqual(boxOf({ x: 1, y: 2, w: 3, h: 4 }), { x: 1, y: 2, w: 3, h: 4 });
  assert.equal(boxOf({ x: 1, y: 2 }), null);
  assert.equal(boxOf({ x: 1, y: 2, w: 0, h: 4 }), null);
  assert.equal(boxOf({ x: 'a', y: 2, w: 3, h: 4 }), null);
});

test('board cards use the same one initial as People rows (issue #184, bug 5)', async () => {
  const { memberRow } = await import('../../gui/ui/list.js');
  const t = (k) => k;
  const row = memberRow(t, [{ name: 'María Castro', color: 'blue' }]);
  assert.equal(row.avatars[0].initial, initial('María Castro'));
  assert.equal(row.avatars[0].initial, 'M');
});
