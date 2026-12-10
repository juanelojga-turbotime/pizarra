// Board cards 4/6 (issue #118): the "should I draw a thumbnail" rule, used when
// the person leaves a board or goes idle on it, and the synchronous encoding
// that still runs while the tab closes. No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldDrawThumb } from '../../gui/thumbs.js';
import { encodeNow } from '../../gui/thumbdraw.js';
import { THUMB_IDLE_MS, THUMB_QUALITY } from '../../gui/limits.js';

const base = { changed: true, role: 'editor', phone: false, version: 12, thumbVersion: 5 };

test('an Editor who changed the board and moved the Board version draws', () => {
  assert.equal(shouldDrawThumb(base), true);
  for (const role of ['owner', 'group_manager', 'admin']) assert.equal(shouldDrawThumb({ ...base, role }), true, role);
});

test('only looking at a board draws nothing', () => {
  assert.equal(shouldDrawThumb({ ...base, changed: false }), false);
  assert.equal(shouldDrawThumb({ ...base, changed: false, pending: true }), false);
});

test('a Viewer never draws, nor a person not yet known', () => {
  assert.equal(shouldDrawThumb({ ...base, role: 'viewer' }), false);
  assert.equal(shouldDrawThumb({ ...base, role: null }), false);
});

test('a phone never draws, whatever the role', () => {
  for (const role of ['editor', 'owner', 'admin']) assert.equal(shouldDrawThumb({ ...base, role, phone: true }), false, role);
});

test('skipped when the Board version has not moved since the stored picture', () => {
  assert.equal(shouldDrawThumb({ ...base, version: 5 }), false);
  assert.equal(shouldDrawThumb({ ...base, version: 4 }), false, 'someone saved a newer one');
  assert.equal(shouldDrawThumb({ ...base, version: 6 }), true);
});

test('no stored picture: draws; unanswered changes count as moved', () => {
  assert.equal(shouldDrawThumb({ ...base, thumbVersion: null }), true);
  assert.equal(shouldDrawThumb({ ...base, version: 5, pending: true }), true);
  assert.equal(shouldDrawThumb({ ...base, version: null }), false, 'the board never loaded');
});

test('idle means two minutes', () => {
  assert.equal(THUMB_IDLE_MS, 2 * 60 * 1000);
});

const canvasGiving = (byType) => ({
  calls: [],
  toDataURL(type, q) {
    this.calls.push([type, q]);
    const v = byType[type];
    if (v instanceof Error) throw v;
    return v ?? 'data:image/png;base64,UE5H';
  },
});

test('encodeNow: WebP at THUMB_QUALITY when the browser makes it', () => {
  const c = canvasGiving({ 'image/webp': 'data:image/webp;base64,V0VCUA==' });
  assert.deepEqual(encodeNow(c), { image: 'V0VCUA==', url: 'data:image/webp;base64,V0VCUA==' });
  assert.deepEqual(c.calls, [['image/webp', THUMB_QUALITY]]);
});

test('encodeNow: JPEG where WebP gives a PNG; null when neither', () => {
  const c = canvasGiving({ 'image/jpeg': 'data:image/jpeg;base64,SlBH' });
  assert.equal(encodeNow(c).image, 'SlBH');
  assert.equal(encodeNow(canvasGiving({})), null);
  assert.equal(encodeNow(canvasGiving({ 'image/webp': new Error('tainted'), 'image/jpeg': new Error('x') })), null);
});
