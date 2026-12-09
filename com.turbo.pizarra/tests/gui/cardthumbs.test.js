// Board cards 3/6 (issue #117): the thumbnail tile's state, the batches the
// list fetches, the cache by board id and thumb_version, "Refresh thumbnail"
// in the card menu, and the capped "+N" tooltip from the #123 review. No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { cardMenuItems, memberRow, TIP_NAMES } from '../../gui/ui/list.js';
import { loadThumbs, makeThumbCache, thumbBatches, tileState } from '../../gui/thumbs.js';
import { THUMB_BATCH } from '../../gui/limits.js';

const en = makeT('en');
const es = makeT('es');
const values = (items) => items.map((i) => i.value || i.type);
const board = (id, v = null) => ({ id, thumb_version: v });

test('menu: Refresh thumbnail for the Owner, a Group manager and the Admin', () => {
  for (const role of ['owner', 'group_manager', 'admin']) {
    const items = cardMenuItems(en, { role }, { isAdmin: role === 'admin', groups: [{ id: 'g' }] });
    assert.deepEqual(values(items), ['rename', 'duplicate', 'refreshThumb', 'divider', 'delete'], role);
    assert.equal(items[2].label, 'Refresh thumbnail');
  }
  assert.equal(cardMenuItems(es, { role: 'owner' }, { groups: [] })[1].label, 'Actualizar miniatura');
  assert.deepEqual(values(cardMenuItems(en, { role: 'owner' }, { groups: [] })),
    ['rename', 'refreshThumb', 'divider', 'delete'], 'no Group to copy into: no duplicate, still refresh');
});

test('menu: never for an Editor or a Viewer, never on a phone', () => {
  assert.deepEqual(cardMenuItems(en, { role: 'editor' }, { groups: [{ id: 'g' }] }), []);
  assert.deepEqual(cardMenuItems(en, { role: 'viewer' }, { groups: [{ id: 'g' }] }), []);
  for (const role of ['owner', 'group_manager', 'admin']) {
    assert.deepEqual(cardMenuItems(en, { role }, { isAdmin: true, groups: [{ id: 'g' }], phone: true }), [], role);
  }
});

test('tile: placeholder with no picture, Skeleton until it comes, then the picture', () => {
  const cache = makeThumbCache();
  assert.equal(tileState(board('A'), cache), 'empty');
  assert.equal(tileState(board('A', 4), cache), 'loading');
  cache.put('A', 4, 'data:image/webp;base64,AA');
  assert.equal(tileState(board('A', 4), cache), 'image');
  assert.equal(cache.get(board('A', 4)), 'data:image/webp;base64,AA');
  assert.equal(tileState(board('A', 5), cache), 'loading', 'a new thumb_version is fetched again');
  assert.equal(tileState(board('A'), cache), 'empty', 'a cleared picture shows the placeholder');
});

test('batches: only the missing pictures, THUMB_BATCH at a time, in list order', () => {
  assert.equal(THUMB_BATCH, 20);
  const cache = makeThumbCache();
  const boards = Array.from({ length: 45 }, (_, i) => board(`B${i}`, i % 3 === 0 ? null : 1));
  cache.put('B1', 1, 'x');
  const batches = thumbBatches(boards, cache);
  const want = boards.filter((b, i) => i % 3 !== 0 && i !== 1).map((b) => b.id);
  assert.deepEqual(batches.flat(), want);
  assert.deepEqual(batches.map((b) => b.length), [20, want.length - 20]);
  assert.deepEqual(thumbBatches([board('A')], cache), []);
});

test('load: fetches once, shows each picture, a left-out board gets the placeholder', async () => {
  const cache = makeThumbCache();
  const calls = [];
  const api = { getThumbnails: async (ids) => {
    calls.push(ids);
    return { thumbnails: [{ board_id: 'A', board_version: 3, type: 'image/webp', image: 'QQ==' },
      { board_id: 'C', board_version: 1, type: 'image/jpeg', image: 'Qw==' }] };
  } };
  const boards = [board('A', 3), board('B', 2), board('C', 2)];
  const shown = [];
  await loadThumbs({ api, boards, cache, show: (id, url) => shown.push([id, url]) });
  assert.deepEqual(calls, [['A', 'B', 'C']]);
  assert.deepEqual(shown, [['A', 'data:image/webp;base64,QQ=='], ['B', null], ['C', null]],
    'C is older than the list names: not taken');
  await loadThumbs({ api, boards: [board('A', 3)], cache, show: () => assert.fail('cached') });
  assert.equal(calls.length, 1, 'an unchanged picture is not fetched again');
});

test('load: a picture saved since the list is newer, and is shown', async () => {
  const api = { getThumbnails: async () => ({
    thumbnails: [{ board_id: 'A', board_version: 5, type: 'image/webp', image: 'QQ==' }] }) };
  const shown = [];
  await loadThumbs({ api, boards: [board('A', 3)], cache: makeThumbCache(), show: (id, url) => shown.push([id, url]) });
  assert.deepEqual(shown, [['A', 'data:image/webp;base64,QQ==']]);
});

test('load: a failed batch shows placeholders; a list that is gone stops', async () => {
  const shown = [];
  await loadThumbs({ api: { getThumbnails: async () => { throw new Error('offline'); } },
    boards: [board('A', 1)], cache: makeThumbCache(), show: (id, url) => shown.push([id, url]) });
  assert.deepEqual(shown, [['A', null]]);
  const many = Array.from({ length: 30 }, (_, i) => board(`B${i}`, 1));
  let n = 0;
  await loadThumbs({ api: { getThumbnails: async () => { n += 1; return { thumbnails: [] }; } },
    boards: many, cache: makeThumbCache(), show: () => {}, stillWanted: () => false });
  assert.equal(n, 1, 'no second batch once the list is gone');
});

test('member row: the "+N" tooltip names at most TIP_NAMES, then "and N more"', () => {
  assert.equal(TIP_NAMES, 10);
  const people = (n) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, color: 'blue' }));
  const exact = memberRow(en, people(3 + TIP_NAMES)).more;
  assert.equal(exact.text, `+${TIP_NAMES}`);
  assert.equal(exact.names, people(3 + TIP_NAMES).slice(3).map((p) => p.name).join(', '));
  const many = memberRow(en, people(100)).more;
  assert.equal(many.text, '+97');
  assert.equal(many.names, `${people(13).slice(3).map((p) => p.name).join(', ')} and 87 more`);
  assert.match(memberRow(es, people(20)).more.names, / y 7 más$/);
});
