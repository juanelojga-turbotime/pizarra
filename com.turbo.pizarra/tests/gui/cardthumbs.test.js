// Board cards 3/6 (issue #117): the thumbnail tile's state, the batches the
// list fetches, the cache by board id and thumb_version, "Refresh thumbnail"
// in the card menu, and the capped "+N" tooltip from the #123 review. No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { cardMenuItems, memberRow, TIP_NAMES } from '../../gui/ui/list.js';
import {
  healThumbs, imageWidth, loadThumbs, makeThumbCache, needsRedraw, thumbBatches, tileState,
} from '../../gui/thumbs.js';
import { THUMB_BATCH, THUMB_HEAL_MAX, THUMB_RECENT_MS } from '../../gui/limits.js';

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

// ---- the list heals itself (issue #175) ----

// The first bytes of a lossy WebP and of a baseline JPEG, `w` pixels wide.
function webpOf(w, h = 9) {
  const b = new Uint8Array(30);
  b.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
  b.set([...'WEBPVP8 '].map((c) => c.charCodeAt(0)), 8);
  b.set([0x9d, 0x01, 0x2a], 23);
  b[26] = w & 0xff; b[27] = w >> 8; b[28] = h & 0xff; b[29] = h >> 8;
  return Buffer.from(b).toString('base64');
}
function jpegOf(w, h = 9) {
  const app0 = [0xff, 0xe0, 0x00, 0x10, ...new Array(14).fill(0)];
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 0xff, w >> 8, w & 0xff, 3, ...new Array(9).fill(0)];
  return Buffer.from([0xff, 0xd8, ...app0, ...sof]).toString('base64');
}

test('imageWidth reads WebP and JPEG headers', () => {
  assert.equal(imageWidth('image/webp', webpOf(480)), 480);
  assert.equal(imageWidth('image/webp', webpOf(192)), 192);
  assert.equal(imageWidth('image/jpeg', jpegOf(320)), 320);
  assert.equal(imageWidth('image/jpeg', jpegOf(192)), 192);
  assert.equal(imageWidth('image/webp', 'QQ=='), null);
  assert.equal(imageWidth('image/jpeg', 'not base64!'), null);
});

const NOW = 1_000_000;
const card = (id, fields = {}) => ({ id, role: 'editor', element_count: 4, board_version: 9, thumb_version: 9, ...fields });
const rule = (b, cache = makeThumbCache(), opts = {}) => needsRedraw(b, { cache, phone: false, now: NOW, ...opts });

test('rule: missing, older or narrower than 320 px is out of date', () => {
  assert.equal(rule(card('A', { thumb_version: null })), true, 'no picture');
  assert.equal(rule(card('A', { thumb_version: 8 })), true, 'older than the board');
  assert.equal(rule(card('A', { thumb_version: 0, board_version: 1 })), true, 'a copy of an out-of-date picture');
  assert.equal(rule(card('A')), false, 'up to date, width not known');
  const cache = makeThumbCache();
  cache.put('A', 9, 'u', 192);
  assert.equal(rule(card('A'), cache), true, 'drawn before #173: 192 wide');
  cache.put('A', 9, 'u', 320);
  assert.equal(rule(card('A'), cache), false, 'the 320x180 fallback is kept');
  cache.put('A', 9, 'u', 480);
  assert.equal(rule(card('A'), cache), false);
});

test('rule: never for a Viewer, on a phone or on an empty board', () => {
  const old = card('A', { thumb_version: null });
  for (const role of ['owner', 'group_manager', 'admin']) assert.equal(rule({ ...old, role }), true, role);
  assert.equal(rule({ ...old, role: 'viewer' }), false);
  assert.equal(rule(old, makeThumbCache(), { phone: true }), false);
  assert.equal(rule({ ...old, element_count: 0 }), false);
});

test('rule: a board this tab drew in the last minute is skipped', () => {
  assert.equal(THUMB_RECENT_MS, 60000);
  const cache = makeThumbCache();
  cache.markDrawn('A', NOW - 59000);
  assert.equal(rule(card('A', { thumb_version: null }), cache), false);
  cache.markDrawn('A', NOW - 61000);
  assert.equal(rule(card('A', { thumb_version: null }), cache), true);
});

// A fake api: one page per board, a save that answers its Board version.
function fakeApi({ failSave = () => false, log = [] } = {}) {
  let inFlight = 0;
  return {
    log,
    getBoard: async (id) => {
      inFlight += 1;
      assert.equal(inFlight, 1, 'one redraw at a time');
      log.push(['get', id]);
      await new Promise((r) => setTimeout(r, 1));
      inFlight -= 1;
      return { as_of: 9, elements: [{ id: 'e', type: 'sticky' }], next_cursor: null };
    },
    saveThumbnail: async (id, version, image) => {
      log.push(['save', id, version, image]);
      if (failSave(id)) throw new Error('offline');
      return { saved: true, thumb_version: version };
    },
  };
}
const draw = (w = 480) => () => ({ image: 'SU1H', url: `data:image/webp;base64,${w}`, width: w });

test('heal: at most 3, latest first, one after another, as "Refresh thumbnail" does', async () => {
  assert.equal(THUMB_HEAL_MAX, 3);
  const boards = ['A', 'B', 'C', 'D', 'E'].map((id) => card(id, { thumb_version: null }));
  boards[1].role = 'viewer';
  const api = fakeApi();
  const cache = makeThumbCache();
  const shown = [];
  await healThumbs({ api, boards, cache, phone: false, t: en, draw: draw(), now: () => NOW,
    show: (id, state) => shown.push([id, state, tileState(boards.find((b) => b.id === id), cache)]) });
  assert.deepEqual(api.log, [['get', 'A'], ['save', 'A', 9, 'SU1H'], ['get', 'C'], ['save', 'C', 9, 'SU1H'],
    ['get', 'D'], ['save', 'D', 9, 'SU1H']]);
  assert.deepEqual(shown, [['A', 'healing', 'healing'], ['A', 'image', 'image'], ['C', 'healing', 'healing'],
    ['C', 'image', 'image'], ['D', 'healing', 'healing'], ['D', 'image', 'image']]);
  assert.equal(boards[0].thumb_version, 9);
  assert.equal(cache.get(boards[0]), 'data:image/webp;base64,480');
  assert.equal(rule(boards[4], cache), true, 'E waits for the next list');
  assert.equal(rule(boards[0], cache, { now: NOW + THUMB_RECENT_MS }), false, 'A is fresh now');
});

test('heal: a failed redraw puts back the old picture or the placeholder, and waits for the next list', async () => {
  const boards = [card('A', { thumb_version: 5 }), card('B', { thumb_version: null })];
  const cache = makeThumbCache();
  cache.put('A', 5, 'old', 480);
  const api = fakeApi({ failSave: () => true });
  const shown = [];
  await healThumbs({ api, boards, cache, phone: false, t: en, draw: draw(), now: () => NOW,
    show: (id, state, url) => shown.push([id, state, url]) });
  assert.deepEqual(shown, [['A', 'healing', null], ['A', 'image', 'old'], ['B', 'healing', null], ['B', 'empty', null]]);
  assert.equal(tileState(boards[0], cache), 'image');
  assert.equal(rule(boards[0], cache), true, 'tried again by the next list');
  assert.equal(api.log.filter((l) => l[0] === 'get').length, 2, 'not tried again in this visit');
});

test('heal: leaving the list stops it; nothing more is sent', async () => {
  const boards = ['A', 'B', 'C'].map((id) => card(id, { thumb_version: null }));
  const api = fakeApi();
  let wanted = true;
  const shown = [];
  const run = healThumbs({ api, boards, cache: makeThumbCache(), phone: false, t: en, draw: draw(),
    now: () => NOW, stillWanted: () => wanted, show: (id, state) => shown.push([id, state]) });
  await new Promise((r) => setImmediate(r));
  wanted = false; // a board opens while A's page is on its way
  await run;
  assert.deepEqual(api.log, [['get', 'A']], 'A is dropped before its save; B and C are not started');
  assert.equal(shown[0][1], 'healing');
});

test('heal: nothing on a phone or for a Viewer', async () => {
  const api = fakeApi();
  const boards = [card('A', { thumb_version: null })];
  await healThumbs({ api, boards, cache: makeThumbCache(), phone: true, t: en, draw: draw(), show: () => {} });
  await healThumbs({ api, boards: [{ ...boards[0], role: 'viewer' }], cache: makeThumbCache(), phone: false,
    t: en, draw: draw(), show: () => {} });
  assert.deepEqual(api.log, []);
});

test('heal: a picture saved at 320x180 is not redrawn on the next list', async () => {
  const boards = [card('A', { thumb_version: 8 })];
  const cache = makeThumbCache();
  cache.put('A', 8, 'old', 192);
  await healThumbs({ api: fakeApi(), boards, cache, phone: false, t: en, draw: draw(320), now: () => NOW, show: () => {} });
  assert.equal(cache.width(boards[0]), 320);
  // The next list, much later: list_boards names the saved picture.
  const next = [card('A', { thumb_version: 9 })];
  assert.equal(rule(next[0], cache, { now: NOW + 10 * THUMB_RECENT_MS }), false);
});

test('load: a fetched picture keeps its width, so an old 192 one is out of date', async () => {
  const api = { getThumbnails: async () => ({ thumbnails: [
    { board_id: 'A', board_version: 9, type: 'image/webp', image: webpOf(192) },
    { board_id: 'B', board_version: 9, type: 'image/jpeg', image: jpegOf(480) }] }) };
  const cache = makeThumbCache();
  const boards = [card('A'), card('B')];
  await loadThumbs({ api, boards, cache, show: () => {} });
  assert.deepEqual([cache.width(boards[0]), cache.width(boards[1])], [192, 480]);
  assert.deepEqual(boards.map((b) => rule(b, cache)), [true, false]);
});
