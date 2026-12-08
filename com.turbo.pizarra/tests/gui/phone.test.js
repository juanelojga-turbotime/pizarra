// Issue #44: the phone view opens a board where text can be read, and the
// board list offers nothing that changes boards on a phone (product 6.11).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { fit, fitReadable, toScreen } from '../../gui/canvas/camera.js';
import { cardMenuItems, listActions } from '../../gui/ui/list.js';
import { PHONE_MIN_ZOOM, PHONE_MARGIN } from '../../gui/limits.js';

const W = 375, H = 812;

test('a small board opens on a phone as the fit does', () => {
  const boxes = [{ x: 0, y: 0, w: 200, h: 100 }, { x: 40, y: 200, w: 200, h: 100 }];
  assert.deepEqual(fitReadable(boxes, W, H), fit(boxes, W, H, PHONE_MARGIN));
  assert.ok(fitReadable(boxes, W, H).zoom >= PHONE_MIN_ZOOM);
});

test('an empty board opens on a phone as the fit does', () => {
  assert.deepEqual(fitReadable([], W, H), fit([], W, H, PHONE_MARGIN));
});

test('a wide board opens on a phone at the readable zoom, on its top-left cluster', () => {
  // A flow of eight boxes, 2,400 wide: the fit would be about 14%.
  const boxes = Array.from({ length: 8 }, (_, i) => ({ x: 100 + i * 300, y: 500 + (i % 2) * 40, w: 200, h: 120 }));
  assert.ok(fit(boxes, W, H).zoom < 0.25);
  const cam = fitReadable(boxes, W, H);
  assert.equal(cam.zoom, PHONE_MIN_ZOOM);
  // The first box sits a margin in from the left edge.
  const [sx] = toScreen(cam, 100, 500);
  assert.equal(sx, PHONE_MARGIN);
  // Up and down, the content fits, so it is centred.
  const [, top] = toScreen(cam, 0, 500);
  const [, bottom] = toScreen(cam, 0, 660);
  assert.ok(Math.abs(top - (H - bottom)) < 1e-6);
});

test('a big board opens at its top-left, taking in a box the view would cut', () => {
  const boxes = [
    { x: 0, y: 100, w: 200, h: 100 },     // nearest the top-left corner
    { x: 250, y: 0, w: 200, h: 80 },      // beside it, higher up
    { x: 4000, y: 3000, w: 200, h: 100 }, // far away
  ];
  const cam = fitReadable(boxes, W, H);
  assert.equal(cam.zoom, PHONE_MIN_ZOOM);
  const [x0, y0] = toScreen(cam, 0, 0);
  assert.equal(x0, PHONE_MARGIN);
  assert.equal(y0, PHONE_MARGIN);
});

test('the board list on a phone offers no changes', () => {
  const data = { is_admin: true, is_manager: true, in_trash: 3 };
  assert.deepEqual(listActions(data), { create: true, trash: true, people: true });
  assert.deepEqual(listActions(data, { phone: true }), { create: false, trash: false, people: false });
  assert.deepEqual(listActions({ is_admin: false, is_manager: false, in_trash: 0 }), { create: false, trash: false, people: false });
  const t = makeT('en');
  assert.equal(cardMenuItems(t, { role: 'owner' }, { isAdmin: true, isManager: true }).length > 0, true);
  assert.deepEqual(cardMenuItems(t, { role: 'owner' }, { isAdmin: true, isManager: true, phone: true }), []);
});

test('the phone list has its empty text in both languages', () => {
  for (const lang of ['en', 'es']) assert.notEqual(makeT(lang)('list.emptyPhone'), 'list.emptyPhone');
});
