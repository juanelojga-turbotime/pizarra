// Board cards 4/6 (issue #118): the "should I draw a thumbnail" rule, used when
// the person leaves a board or goes idle on it, and the synchronous encoding
// that still runs while the tab closes. No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldDrawThumb } from '../../gui/thumbs.js';
import { encodeNow, encodeSteps, base64Bytes } from '../../gui/thumbdraw.js';
import { THUMB_IDLE_MS, THUMB_QUALITY, MAX_THUMB_BYTES } from '../../gui/limits.js';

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

test('idle means 15 seconds (issue #175)', () => {
  assert.equal(THUMB_IDLE_MS, 15 * 1000);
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

// ---- the size steps (issue #173) ----

// A canvas whose WebP at quality q is `bytes(w, q)` bytes long.
const sized = (w, bytes, log) => ({
  toDataURL(type, q) {
    log.push([w, type, q]);
    if (type !== 'image/webp') return 'data:image/png;base64,';
    return `data:image/webp;base64,${'A'.repeat(Math.ceil((bytes(w, q) * 4) / 3))}`;
  },
});
const stepsWith = (bytes) => {
  const log = [];
  const sizes = [];
  const out = encodeSteps((w, h) => { sizes.push([w, h]); return sized(w, bytes, log); });
  return { out, log, sizes };
};

test('base64Bytes counts the bytes behind the padding', () => {
  assert.equal(base64Bytes('QQ=='), 1);
  assert.equal(base64Bytes('QUI='), 2);
  assert.equal(base64Bytes('QUJD'), 3);
});

test('steps: a picture that fits at once is 480x270 at quality 0.7', () => {
  const { out, log, sizes } = stepsWith(() => 1000);
  assert.equal(out.width, 480);
  assert.equal(out.height, 270);
  assert.deepEqual(sizes, [[480, 270]]);
  assert.deepEqual(log, [[480, 'image/webp', 0.7]]);
});

test('steps: a busy picture is encoded again at 0.55, 0.4, 0.25 until it fits', () => {
  const { out, log } = stepsWith((w, q) => (q > 0.4 ? MAX_THUMB_BYTES + 1 : MAX_THUMB_BYTES));
  assert.equal(out.width, 480);
  assert.deepEqual(log.map((l) => l[2]), [0.7, 0.55, 0.4]);
  assert.ok(base64Bytes(out.image) <= MAX_THUMB_BYTES);
});

test('steps: still too big at 0.25: drawn at 320x180 with the same steps', () => {
  const { out, log, sizes } = stepsWith((w, q) => (w === 480 || q > 0.55 ? 40000 : 20000));
  assert.deepEqual(sizes, [[480, 270], [320, 180]]);
  assert.deepEqual(log.map((l) => [l[0], l[2]]),
    [[480, 0.7], [480, 0.55], [480, 0.4], [480, 0.25], [320, 0.7], [320, 0.55]]);
  assert.equal(out.width, 320);
  assert.equal(out.height, 180);
});

test('steps: nothing fits, or nothing encodes: null; an empty board clears', () => {
  assert.equal(stepsWith(() => 99999).out, null);
  assert.equal(encodeSteps(() => ({ toDataURL: () => 'data:image/png;base64,' })), null);
  assert.deepEqual(encodeSteps(() => null), { image: '', url: null });
});
