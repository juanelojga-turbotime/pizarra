// Issue #178, part B: canvas behaviour. The pure geometry behind the nearest
// Quick-add plus, the Quick-add preview (the same element and arrow a click
// creates), Alt + resize from the centre, the Alt row of the shortcuts panel,
// and see-through drawing (an Alt-drag's copy). The browser flows test the
// rest (tests/e2e/flows.mjs, flow 24).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearestSide, plusHit, plusPoints, PLUS_R } from '../../gui/canvas/overlay.js';
import { toScreen } from '../../gui/canvas/camera.js';
import { quickAddParts, OPPOSITE } from '../../gui/tools/quickadd.js';
import { arrowGeometry } from '../../gui/canvas/draw/arrow.js';
import { anchorPoint } from '../../gui/canvas/route.js';
import { resizeBox } from '../../gui/canvas/draw/frame.js';
import { drawShape } from '../../gui/canvas/draw/shape.js';
import { shortcutsFor } from '../../gui/ui/help.js';
import { makeT } from '../../gui/i18n.js';
import { makeStore } from '../../gui/store.js';
import { QUICK_ADD_GAP } from '../../gui/limits.js';
import { makeLayoutCache } from '../../gui/text/layout.js';

const SIDES = ['right', 'bottom', 'left', 'top'];
const sticky = { id: 'st', type: 'sticky', x: 100, y: 100, w: 200, h: 200, z: 'a0', color: 'pink', wide: false, locked: false };
const wide = { ...sticky, id: 'wd', w: 400, wide: true };
const rect = { id: 're', type: 'rect', x: -300, y: 40, w: 160, h: 80, z: 'a1', fill: 'blue', locked: false };
const cams = [0.5, 1, 2].map((zoom) => ({ x: 50, y: 20, zoom }));
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;

// ---- the nearest plus ----

test('the side nearest the pointer, at 50%, 100% and 200%', () => {
  for (const cam of cams) {
    for (const el of [sticky, wide, rect]) {
      const [x0, y0] = toScreen(cam, el.x, el.y);
      const [x1, y1] = toScreen(cam, el.x + el.w, el.y + el.h);
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      // Just inside each edge, in its middle.
      assert.equal(nearestSide(el, cam, x1 - 3, cy), 'right');
      assert.equal(nearestSide(el, cam, cx, y1 - 3), 'bottom');
      assert.equal(nearestSide(el, cam, x0 + 3, cy), 'left');
      assert.equal(nearestSide(el, cam, cx, y0 + 3), 'top');
      // Outside, the edge the point faces: in the band around the element.
      assert.equal(nearestSide(el, cam, x1 + 20, y0 + 5), 'right');
      assert.equal(nearestSide(el, cam, x0 + 5, y1 + 20), 'bottom');
      // A wide sticky: near its top-right corner but along the top, the top.
      if (el === wide) assert.equal(nearestSide(el, cam, x1 - 40 * cam.zoom, y0 + 5), 'top');
    }
  }
});

test('each plus is on its own side, so the travel from the element to it keeps that side', () => {
  for (const cam of cams) {
    for (const el of [sticky, wide, rect]) {
      const pts = plusPoints(el, cam.zoom);
      const [cx, cy] = toScreen(cam, el.x + el.w / 2, el.y + el.h / 2);
      for (const side of SIDES) {
        const [px, py] = toScreen(cam, ...pts[side]);
        // From halfway along the way out to the plus itself, the side stays.
        for (let k = 0.5; k <= 1.0001; k += 0.05) {
          assert.equal(nearestSide(el, cam, cx + (px - cx) * k, cy + (py - cy) * k), side, `${el.id} ${side} ${cam.zoom} ${k}`);
        }
      }
    }
  }
});

test('only the nearest plus takes a press, with today\'s reach in screen pixels', () => {
  for (const cam of cams) {
    for (const side of SIDES) {
      const [px, py] = toScreen(cam, ...plusPoints(sticky, cam.zoom)[side]);
      assert.equal(plusHit(sticky, cam, px, py), side);
      // The edge of the plus and the 2 px around it, toward the outside.
      const out = { right: [1, 0], left: [-1, 0], bottom: [0, 1], top: [0, -1] }[side];
      assert.equal(plusHit(sticky, cam, px + out[0] * (PLUS_R + 2), py + out[1] * (PLUS_R + 2)), side);
      assert.equal(plusHit(sticky, cam, px + out[0] * (PLUS_R + 4), py + out[1] * (PLUS_R + 4)), null);
    }
    // Off every plus: near a corner, in the band.
    const [x1, y1] = toScreen(cam, sticky.x + sticky.w, sticky.y + sticky.h);
    assert.equal(plusHit(sticky, cam, x1 + 10, y1 + 10), null);
  }
});

// ---- the Quick-add preview is what the click creates ----

test('Quick-add makes a copy of the same kind on that side, joined by an arrow bound to both', () => {
  const store = makeStore();
  for (const src of [sticky, wide, rect]) {
    for (const side of SIDES) {
      const { el, arrow } = quickAddParts(store, src, side, null, 'straight');
      assert.equal(el.type, src.type);
      assert.equal(el.w, src.w);
      if (src.type === 'sticky') { assert.equal(el.color, src.color); assert.equal(el.wide, src.wide); } else assert.equal(el.fill, src.fill);
      assert.equal(arrow.from_id, src.id);
      assert.equal(arrow.from_anchor, side);
      assert.equal(arrow.to_id, el.id);
      assert.equal(arrow.to_anchor, OPPOSITE[side]);
      assert.ok(arrow.z > el.z, 'the arrow is above the new element');
      const gap = { right: el.x - (src.x + src.w), left: src.x - (el.x + el.w), bottom: el.y - (src.y + src.h), top: src.y - (el.y + el.h) }[side];
      assert.ok(gap >= QUICK_ADD_GAP, `${src.id} ${side} gap ${gap}`);
    }
  }
});

test('the preview\'s arrow always has a route, from the plus side to the new element', () => {
  const store = makeStore();
  for (const src of [sticky, wide, rect]) {
    for (const side of SIDES) {
      for (const at of [null, [src.x + 900, src.y - 400], [src.x + src.w + 30, src.y]]) {
        const { el, arrow } = quickAddParts(store, src, side, at, 'straight');
        const boxOf = (id) => (id === el.id ? el : id === src.id ? src : null);
        const geo = arrowGeometry(arrow, boxOf, null, null);
        assert.ok(geo && geo.points.length >= 2, `${src.id} ${side} ${at}`);
        if (!at) {
          const start = geo.points[0];
          const end = geo.points[geo.points.length - 1];
          const [sx, sy] = anchorPoint(src, side);
          const [ex, ey] = anchorPoint(el, OPPOSITE[side]);
          assert.ok(Math.hypot(start[0] - sx, start[1] - sy) < QUICK_ADD_GAP / 2, 'starts at the plus side');
          assert.ok(Math.hypot(end[0] - ex, end[1] - ey) < QUICK_ADD_GAP / 2, 'ends at the new element');
          assert.ok(Math.hypot(end[0] - start[0], end[1] - start[1]) > 0, 'has a length');
        }
      }
      // The elbow style too.
      const { el, arrow } = quickAddParts(store, src, side, null, 'elbow');
      const geo = arrowGeometry(arrow, (id) => (id === el.id ? el : src), null, null);
      assert.ok(geo && geo.points.length >= 2);
    }
  }
});

// ---- Alt + resize from the centre ----

const centre = (b) => [b.x + b.w / 2, b.y + b.h / 2];
const box = { x: 100, y: 200, w: 160, h: 80 };
const KEYS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

test('Alt keeps the centre on every handle, with and without Shift', () => {
  for (const key of KEYS) {
    for (const keep of [false, true]) {
      for (const [dx, dy] of [[30, 20], [-20, -10], [44, -6]]) {
        const b = resizeBox(box, key, dx, dy, 24, keep, true);
        const [cx, cy] = centre(b);
        assert.ok(near(cx, 180) && near(cy, 240), `${key} keep=${keep} (${dx},${dy}): centre ${cx},${cy}`);
      }
    }
  }
  // The opposite side moves by the same amount: twice the growth.
  assert.deepEqual(resizeBox(box, 'e', 30, 0, 24, false, true), { x: 70, y: 200, w: 220, h: 80 });
  assert.deepEqual(resizeBox(box, 'n', 0, -10, 24, false, true), { x: 100, y: 190, w: 160, h: 100 });
  // With Shift on a corner, the proportions too.
  const both = resizeBox(box, 'se', 40, 0, 24, true, true);
  assert.ok(near(both.w / both.h, 2, 0.05), `ratio ${both.w / both.h}`);
});

test('without Alt the opposite edge stays put, as before', () => {
  assert.deepEqual(resizeBox(box, 'e', 30, 0, 24), { x: 100, y: 200, w: 190, h: 80 });
  assert.deepEqual(resizeBox(box, 'w', 30, 0, 24), { x: 130, y: 200, w: 130, h: 80 });
  const b = resizeBox(box, 'nw', -20, -20, 24, true);
  assert.equal(b.x + b.w, 260);
  assert.equal(b.y + b.h, 280);
});

test('Alt keeps the minimum size, and the centre', () => {
  const b = resizeBox(box, 'se', -500, -500, 24, false, true);
  assert.equal(b.w, 24);
  assert.equal(b.h, 24);
  const [cx, cy] = centre(b);
  assert.ok(near(cx, 180) && near(cy, 240));
});

// ---- the shortcuts panel ----

test('the shortcuts panel lists Alt + resize, as Option on a Mac', () => {
  for (const lang of ['en', 'es', 'pt']) {
    const t = makeT(lang);
    const row = shortcutsFor(t, 'editor').find((r) => r.id === 'resizeCentre');
    assert.ok(row, lang);
    assert.deepEqual(row.keys, ['Alt']);
    assert.notEqual(row.label, 'help.resizeCentre', `${lang} has the words`);
    assert.deepEqual(shortcutsFor(t, 'editor', true).find((r) => r.id === 'resizeCentre').keys, ['Option']);
  }
  assert.equal(shortcutsFor(makeT('en'), 'viewer').some((r) => r.id === 'resizeCentre'), false);
});

// ---- see-through drawing ----

test('a shape drawn see-through stays see-through, border included', () => {
  const seen = [];
  const ctx = new Proxy({ globalAlpha: 0.5 }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return (...args) => { if (prop === 'stroke' || prop === 'fill') seen.push([prop, target.globalAlpha]); return args[0]; };
    },
    set(target, prop, value) { target[prop] = value; return true; },
  });
  const tokens = { tints: { blue: '#cde' }, onTints: { blue: '#123' }, text: '#000', borderStrong: '#888', font: 'Inter' };
  drawShape(ctx, { ...rect, text: { s: '', marks: [] } }, 1, tokens, makeLayoutCache(() => (t) => t.length * 10), { hideText: true });
  assert.ok(seen.length >= 2);
  assert.ok(seen.every(([, a]) => a <= 0.5), JSON.stringify(seen));
  assert.equal(ctx.globalAlpha, 0.5, 'the caller\'s alpha is left as it was');
});
