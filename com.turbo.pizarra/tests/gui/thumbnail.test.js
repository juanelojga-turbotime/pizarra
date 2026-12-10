// Board cards 2/6 (issue #116): the board card thumbnail is drawn by PNG
// export's scene code, fitted into 16:9, with the light theme's tokens, as
// WebP or JPEG. The parts with no DOM; PNG export's own maths are in
// finishing.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { exportBounds, thumbFit, renderThumbnail, encodeThumbnail } from '../../gui/png.js';
import { lightRootVars, lightVarsFound } from '../../gui/canvas/tokens.js';
import {
  EXPORT_MARGIN, THUMB_W, THUMB_H, THUMB_QUALITY, THUMB_QUALITIES, THUMB_SMALL_W, THUMB_SMALL_H, MAX_THUMB_BYTES,
} from '../../gui/limits.js';

const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} != ${b}`);

// ---- the 16:9 fit ----

test('the thumbnail is 480 by 270, 16:9; the fallback 320 by 180; 32 KB at most', () => {
  assert.equal(THUMB_W, 480);
  assert.equal(THUMB_H, 270);
  assert.equal(THUMB_W * 9, THUMB_H * 16);
  assert.equal(THUMB_SMALL_W, 320);
  assert.equal(THUMB_SMALL_H, 180);
  assert.equal(THUMB_SMALL_W * 9, THUMB_SMALL_H * 16);
  assert.equal(MAX_THUMB_BYTES, 32768);
  assert.equal(THUMB_QUALITY, 0.7);
  assert.deepEqual(THUMB_QUALITIES, [0.7, 0.55, 0.4, 0.25]);
});

test('the fit takes another size when asked', () => {
  const f = thumbFit({ x: 0, y: 0, w: 1600, h: 900 }, THUMB_SMALL_W, THUMB_SMALL_H);
  assert.equal(f.width, 320);
  assert.equal(f.height, 180);
  close(f.scale, 320 / 1600, 'scale');
});

test('a wide board fills the width and is centred from top to bottom', () => {
  const box = { x: 0, y: 0, w: 1600, h: 300 };
  const f = thumbFit(box);
  assert.equal(f.width, THUMB_W);
  assert.equal(f.height, THUMB_H);
  close(f.scale, THUMB_W / 1600, 'scale');
  close(f.w, 1600, 'w');
  close(f.h, 900, 'h');
  close(f.x, 0, 'x');
  close(f.y, -300, 'y'); // (900 - 300) / 2 above
  close(f.w / f.h, 16 / 9, 'ratio');
});

test('a tall board fills the height and is centred from side to side', () => {
  const box = { x: 100, y: 50, w: 200, h: 900 };
  const f = thumbFit(box);
  close(f.scale, THUMB_H / 900, 'scale');
  close(f.h, 900, 'h');
  close(f.w, 1600, 'w');
  close(f.x, 100 - 700, 'x');
  close(f.y, 50, 'y');
});

test('the fitted box holds the whole export box, so nothing is cut', () => {
  for (const box of [
    { x: -40, y: 7, w: 1, h: 1 },
    { x: 0, y: 0, w: 16, h: 9 },
    { x: 3, y: -9, w: 12345, h: 17 },
    { x: 3, y: -9, w: 17, h: 12345 },
  ]) {
    const f = thumbFit(box);
    assert.ok(f.x <= box.x + 1e-9 && f.y <= box.y + 1e-9, JSON.stringify(box));
    assert.ok(f.x + f.w >= box.x + box.w - 1e-9 && f.y + f.h >= box.y + box.h - 1e-9, JSON.stringify(box));
    close(f.w * f.scale, THUMB_W, 'width in pixels');
    close(f.h * f.scale, THUMB_H, 'height in pixels');
  }
});

test('the thumbnail covers every element and the export margin', () => {
  const els = [
    { id: 'a', type: 'sticky', x: 0, y: 0, w: 200, h: 200 },
    { id: 'b', type: 'shape', x: 1000, y: 100, w: 100, h: 100 },
  ];
  const f = thumbFit(exportBounds(els, (el) => el));
  assert.ok(f.x <= -EXPORT_MARGIN && f.x + f.w >= 1100 + EXPORT_MARGIN);
  assert.ok(f.y <= -EXPORT_MARGIN && f.y + f.h >= 200 + EXPORT_MARGIN);
});

test('an empty board gives no picture, not an empty one', () => {
  assert.equal(thumbFit(null), null);
  const opts = { tokens: {}, arrowGeo: () => null, drawnBox: (el) => el };
  assert.equal(renderThumbnail([], opts), null);
  // An arrow whose route cannot be worked out has no box either.
  assert.equal(renderThumbnail([{ id: 'r', type: 'arrow' }], opts), null);
});

// ---- the encode fallback ----

// A canvas with only toBlob: makes the types in `can`, and a PNG for any other
// (what browsers do for a type they cannot encode).
function fakeCanvas(can) {
  const asked = [];
  return {
    asked,
    toBlob(cb, type, quality) {
      asked.push([type, quality]);
      queueMicrotask(() => cb({ type: can.includes(type) ? type : 'image/png', size: 1 }));
    },
  };
}

test('the thumbnail is WebP at quality 0.7 where the browser can make it', async () => {
  const c = fakeCanvas(['image/webp', 'image/jpeg']);
  const out = await encodeThumbnail(c);
  assert.equal(out.type, 'image/webp');
  assert.equal(out.blob.type, 'image/webp');
  assert.deepEqual(c.asked, [['image/webp', 0.7]]);
});

test('the thumbnail is JPEG at quality 0.7 where the browser cannot make WebP', async () => {
  const c = fakeCanvas(['image/jpeg']);
  const out = await encodeThumbnail(c);
  assert.equal(out.type, 'image/jpeg');
  assert.deepEqual(c.asked, [['image/webp', 0.7], ['image/jpeg', 0.7]]);
});

test('no thumbnail when the browser makes neither', async () => {
  assert.equal(await encodeThumbnail(fakeCanvas([])), null);
  const none = { toBlob: (cb) => queueMicrotask(() => cb(null)) };
  assert.equal(await encodeThumbnail(none), null);
  const throws = { toBlob: () => { throw new Error('tainted'); } };
  assert.equal(await encodeThumbnail(throws), null);
});

// ---- the light theme's tokens ----

// Plain objects shaped like CSSOM rules.
const style = (vars) => {
  const names = Object.keys(vars);
  const st = { length: names.length, getPropertyValue: (n) => vars[n] ?? '' };
  names.forEach((n, i) => { st[i] = n; });
  return st;
};
const rule = (selectorText, vars) => ({ selectorText, style: style(vars) });

test('the light root takes the plain :root values, not the dark ones', () => {
  const sheets = [
    {
      cssRules: [
        rule(':root', { '--pana-color-background-body': '#F9F8F6', 'color-scheme': 'light', '--pana-color-text-primary': '#1B2330' }),
        rule(':root[data-theme="dark"]', { '--pana-color-background-body': '#262422' }),
        { media: { mediaText: '(prefers-color-scheme: dark)' }, cssRules: [rule(':root:not([data-theme])', { '--pana-color-background-body': '#262422' })] },
        { media: { mediaText: '(prefers-color-scheme: dark)' }, cssRules: [rule(':root', { '--pana-color-text-primary': '#F3EADF' })] },
        { cssRules: [rule(':root', { '--pana-tint-blue': ' light-dark(#E2EAF1, #45403A) ' })] }, // @layer
        rule('.pana-badge', { '--_bg': 'red' }),
      ],
    },
    { get cssRules() { throw new Error('SecurityError'); } }, // another origin's sheet
  ];
  assert.deepEqual(new Map(lightRootVars(sheets)), new Map([
    ['--pana-color-background-body', '#F9F8F6'],
    ['--pana-color-text-primary', '#1B2330'],
    ['--pana-tint-blue', 'light-dark(#E2EAF1, #45403A)'],
  ]));
  assert.deepEqual(lightRootVars(undefined), []);
});

test('every token either dark theme changes on :root has a light value on a plain :root', () => {
  const css = readFileSync(fileURLToPath(new URL('../../gui/design/pana.css', import.meta.url)), 'utf8');
  const blocks = (re) => [...css.matchAll(re)].map((m) => m[1]).join('\n');
  const names = (text) => new Set([...text.matchAll(/(--pana-[\w-]+)\s*:/g)].map((m) => m[1]));
  const light = names(blocks(/(?:^|[\s}])(?<![\w\])]):root\s*\{([^}]*)\}/g));
  // The dark theme chosen in Pana (data-theme="dark")...
  const chosen = names(blocks(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/g));
  // ...and the system's dark scheme when no theme is chosen.
  const system = names(blocks(/@media\s*\(\s*prefers-color-scheme:\s*dark\s*\)\s*\{\s*:root(?::not\(\[data-theme\]\))?\s*\{([^}]*)\}/g));
  assert.ok(chosen.size > 10, chosen.size);
  assert.ok(system.size > 10, system.size);
  for (const n of chosen) assert.ok(light.has(n), `data-theme="dark": ${n}`);
  for (const n of system) assert.ok(light.has(n), `prefers-color-scheme: dark: ${n}`);
});

test('the light theme not found: a warning once, and light is false', () => {
  const warned = [];
  const warn = (...a) => warned.push(a);
  assert.equal(lightVarsFound([['--pana-color-background-body', '#F9F8F6']], warn), true);
  assert.equal(warned.length, 0);
  assert.equal(lightVarsFound([], warn), false);
  assert.equal(lightVarsFound([], warn), false);
  assert.equal(warned.length, 1);
  assert.match(String(warned[0][0]), /light theme/);
});
