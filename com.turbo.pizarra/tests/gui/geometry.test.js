import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCamera, toScreen, toBoard, panBy, zoomAt, stepZoom, fit, boundsOf, anyInView, wheel, clampZoom } from '../../gui/canvas/camera.js';
import { SpatialGrid } from '../../gui/canvas/grid.js';
import { dotSpacing } from '../../gui/canvas/scene.js';
import { ZOOM_MIN, ZOOM_MAX, DOT_MIN_PX } from '../../gui/limits.js';

const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} != ${b}`);

test('screen and board units round-trip', () => {
  const cam = { x: 100, y: -50, zoom: 2 };
  assert.deepEqual(toScreen(cam, 110, -40), [20, 20]);
  assert.deepEqual(toBoard(cam, 20, 20), [110, -40]);
});

test('panning follows the pointer', () => {
  const cam = panBy({ x: 0, y: 0, zoom: 2 }, 20, -10);
  assert.deepEqual(cam, { x: -10, y: 5, zoom: 2 });
});

test('zooming keeps the point under the pointer still', () => {
  const cam = { x: 37, y: 12, zoom: 0.8 };
  const before = toBoard(cam, 300, 200);
  const after = zoomAt(cam, 2.5, 300, 200);
  const moved = toBoard(after, 300, 200);
  close(moved[0], before[0], 'x');
  close(moved[1], before[1], 'y');
  assert.equal(after.zoom, 2.5);
});

test('zoom stays between 10% and 400%', () => {
  assert.equal(clampZoom(0.01), ZOOM_MIN);
  assert.equal(clampZoom(99), ZOOM_MAX);
  assert.equal(clampZoom(NaN), 1);
  assert.equal(zoomAt(makeCamera(), 10, 0, 0).zoom, ZOOM_MAX);
});

test('zoom steps', () => {
  assert.equal(stepZoom(1, 1), 1.25);
  assert.equal(stepZoom(1, -1), 0.75);
  assert.equal(stepZoom(0.71, 1), 0.75);
  assert.equal(stepZoom(0.71, -1), 0.5);
  assert.equal(stepZoom(ZOOM_MAX, 1), ZOOM_MAX);
  assert.equal(stepZoom(ZOOM_MIN, -1), ZOOM_MIN);
});

test('fit shows every box, at most 100%', () => {
  const boxes = [{ x: 0, y: 0, w: 200, h: 200 }, { x: 900, y: 700, w: 200, h: 200 }];
  assert.deepEqual(boundsOf(boxes), { x: 0, y: 0, w: 1100, h: 900 });
  const cam = fit(boxes, 800, 600, 50);
  assert.ok(cam.zoom < 1);
  for (const b of boxes) {
    const [sx, sy] = toScreen(cam, b.x, b.y);
    const [ex, ey] = toScreen(cam, b.x + b.w, b.y + b.h);
    assert.ok(sx >= 49.999 && sy >= 49.999 && ex <= 750.001 && ey <= 550.001, 'inside the margin');
  }
  const small = fit([{ x: 10, y: 10, w: 20, h: 20 }], 800, 600);
  assert.equal(small.zoom, 1, 'a small board is not blown up');
  const [cx, cy] = toScreen(small, 20, 20);
  assert.deepEqual([cx, cy], [400, 300], 'centred');
});

test('fit of an empty board puts 0, 0 in the middle at 100%', () => {
  assert.deepEqual(fit([], 800, 600), { x: -400, y: -300, zoom: 1 });
});

test('back to content: whether any box touches the view', () => {
  const boxes = [{ x: 0, y: 0, w: 100, h: 100 }];
  assert.equal(anyInView(boxes, { x: -50, y: -50, zoom: 1 }, 800, 600), true);
  assert.equal(anyInView(boxes, { x: 5000, y: 5000, zoom: 1 }, 800, 600), false);
  assert.equal(anyInView([], { x: 0, y: 0, zoom: 1 }, 800, 600), false);
});

test('the wheel pans, Shift pans sideways, Ctrl or Cmd zooms on the pointer', () => {
  const cam = { x: 0, y: 0, zoom: 1 };
  assert.deepEqual(wheel(cam, { deltaX: 0, deltaY: 30 }, 0, 0), { x: 0, y: 30, zoom: 1 });
  assert.deepEqual(wheel(cam, { deltaX: 0, deltaY: 30, shiftKey: true }, 0, 0), { x: 30, y: 0, zoom: 1 });
  assert.deepEqual(wheel(cam, { deltaX: 0, deltaY: 1, deltaMode: 1 }, 0, 0), { x: 0, y: 16, zoom: 1 });
  const zoomed = wheel(cam, { deltaY: -100, ctrlKey: true }, 100, 100);
  assert.ok(zoomed.zoom > 1);
  close(toBoard(zoomed, 100, 100)[0], 100, 'pointer stays');
  assert.ok(wheel(cam, { deltaY: 100, metaKey: true }, 0, 0).zoom < 1);
});

test('the grid index finds boxes by area', () => {
  const g = new SpatialGrid(512);
  g.set('a', { x: 0, y: 0, w: 100, h: 100 });
  g.set('b', { x: 2000, y: 2000, w: 100, h: 100 });
  g.set('wide', { x: -600, y: 0, w: 1800, h: 10 });
  assert.deepEqual([...g.query({ x: -10, y: -10, w: 50, h: 50 })].sort(), ['a', 'wide']);
  assert.deepEqual([...g.query({ x: 1900, y: 1900, w: 300, h: 300 })], ['b']);
  assert.equal(g.query({ x: 600, y: 600, w: 10, h: 10 }).size, 0, 'same cell, no overlap');
  g.set('a', { x: 3000, y: 3000, w: 10, h: 10 });
  assert.ok(!g.query({ x: 0, y: 0, w: 100, h: 100 }).has('a'), 'moved');
  g.delete('b');
  assert.equal(g.size, 2);
  g.clear();
  assert.equal(g.size, 0);
});

test('dots thin out when they get close', () => {
  assert.equal(dotSpacing(1), 24);
  for (const z of [0.1, 0.2, 0.33, 0.5]) assert.ok(dotSpacing(z) * z >= DOT_MIN_PX, String(z));
  assert.ok(dotSpacing(0.1) > dotSpacing(1));
});

test('the hover reaches every quick-add plus at 50%, 100% and 200% (issue #17)', async () => {
  const { plusPoints, plusReach, nearPluses, PLUS_R, sides, HOVER_SLACK_PX } = await import('../../gui/canvas/overlay.js');
  const el = { x: 100, y: 50, w: 200, h: 200 };
  // The reach in plain numbers: 20 board units out, then 6 + 11 + 2 screen pixels.
  assert.deepEqual([0.5, 1, 2].map(plusReach), [29, 39, 59]);
  for (const zoom of [0.5, 1, 2]) {
    const cam = { ...makeCamera(), x: -30, y: 10, zoom };
    const [cx, cy] = toScreen(cam, el.x + el.w / 2, el.y + el.h / 2);
    for (const side of sides) {
      const [px, py] = toScreen(cam, ...plusPoints(el, zoom)[side]);
      // Every step from the sticky's centre to the plus, and past it to its far edge.
      const len = Math.hypot(px - cx, py - cy);
      const ux = (px - cx) / len, uy = (py - cy) / len;
      for (let d = 0; d <= len + PLUS_R; d += 1) {
        assert.ok(nearPluses(el, cam, cx + ux * d, cy + uy * d), `${side} at ${zoom}: ${d} px from the centre`);
      }
      // Within 24 px past the pluses' reach it stays; farther out, it goes.
      const out = len - (side === 'left' || side === 'right' ? el.w : el.h) * zoom / 2;
      assert.equal(HOVER_SLACK_PX, 24);
      const slack = len + (plusReach(zoom) - out) + HOVER_SLACK_PX - 1;
      assert.ok(nearPluses(el, cam, cx + ux * slack, cy + uy * slack), `${side} within the slack at ${zoom}`);
      const far = len + (plusReach(zoom) - out) + HOVER_SLACK_PX + 1;
      assert.equal(nearPluses(el, cam, cx + ux * far, cy + uy * far), false, `${side} beyond the reach at ${zoom}`);
    }
  }
});

test('a text box frame keeps clear of its text, and its handles sit on that frame (issue #43)', async () => {
  const { frameGap, handleScreen, resizeHandles } = await import('../../gui/canvas/overlay.js');
  const { TEXT_FRAME_PX } = await import('../../gui/limits.js');
  const cam = { ...makeCamera(), x: 0, y: 0, zoom: 1 };
  const text = { type: 'text', x: 100, y: 50, w: 80, h: 22 };
  assert.ok(TEXT_FRAME_PX >= 4);
  assert.equal(frameGap(text), TEXT_FRAME_PX);
  assert.equal(frameGap({ type: 'rect' }), 1, 'other elements keep the 1 px frame');
  const [w, e] = resizeHandles(text, text).map((hd) => handleScreen(cam, text, hd));
  assert.deepEqual(w, [100 - (TEXT_FRAME_PX - 1), 61]);
  assert.deepEqual(e, [180 + (TEXT_FRAME_PX - 1), 61]);
  const rect = { type: 'rect', x: 0, y: 0, w: 10, h: 10 };
  assert.deepEqual(handleScreen(cam, rect, { key: 'e', x: 10, y: 5 }), [10, 5]);
});

// Step 4: shapes and text boxes (whiteboard-frontend.md, sections 9 to 11).
import { shapeArea, shapeNeed, textFrame, textBoxSize, textTop, lineLeft, linkHit, resizeBox, hasText } from '../../gui/canvas/draw/frame.js';
import { layoutText as layOut4 } from '../../gui/text/layout.js';

const mono4 = () => (s) => s.length * 10;

test('the text area of each shape, and the height its text needs', () => {
  assert.deepEqual(shapeArea('rect', 200, 100), { x: 16, y: 16, w: 168, h: 68 });
  const e = shapeArea('ellipse', 200, 200);
  assert.ok(Math.abs(e.w - (200 * Math.SQRT1_2 - 16)) < 1e-9);
  assert.equal(shapeArea('diamond', 200, 200).w, 84);
  assert.equal(shapeNeed('rect', 100), 132);
  assert.equal(shapeNeed('diamond', 100), 232);
  // What a shape needs always fits its text again.
  for (const type of ['rect', 'ellipse', 'diamond']) {
    assert.ok(shapeArea(type, 200, shapeNeed(type, 157)).h >= 157 - 1e-9, type);
  }
});

test('text boxes grow sideways, or wrap at a fixed width', () => {
  const free = { type: 'text', x: 0, y: 0, w: 10, h: 10, size: 'large', fixed_width: false, text: { s: 'abc\nab', marks: [] } };
  const f = textFrame(free, 'Inter');
  assert.equal(f.w, Infinity);
  const laid = layOut4(free.text, f.w, f.fonts, mono4);
  assert.deepEqual(textBoxSize(free, laid), { w: 31, h: 112 });
  const empty = layOut4({ s: '', marks: [] }, Infinity, f.fonts, mono4);
  assert.deepEqual(textBoxSize({ ...free, size: 'small' }, empty), { w: 8, h: 23 });
  const fixed = { ...free, fixed_width: true, w: 25 };
  assert.equal(textFrame(fixed, 'Inter').w, 25);
  assert.equal(textBoxSize(fixed, layOut4(fixed.text, 25, f.fonts, mono4)).w, 25);
  assert.equal(hasText(free) && hasText({ type: 'diamond' }) && !hasText({ type: 'arrow' }), true);
});

test('shape text is centred, and a link is found under the pointer', () => {
  const el = { type: 'rect', x: 0, y: 0, w: 232, h: 132, fill: 'blue',
    text: { s: 'see docs', marks: [{ link: [4, 8], href: 'https://d.example' }] } };
  const f = textFrame(el, 'Inter');
  const laid = layOut4(el.text, f.w, f.fonts, mono4);
  // One line of 80 in an area 200 wide and 100 high, from (16, 16).
  assert.equal(lineLeft(f, laid.lines[0]), 16 + 60);
  assert.equal(textTop(f, laid), 16 + (100 - 22.4) / 2);
  const y = textTop(f, laid) + 5;
  assert.equal(linkHit(f, laid, 76 + 45, y), 'https://d.example');
  assert.equal(linkHit(f, laid, 76 + 15, y), null);
  assert.equal(linkHit(f, laid, 76 + 45, y + 40), null);
});

test('resizing keeps the opposite side, the minimum and, with Shift, the proportions', () => {
  const box = { x: 0, y: 0, w: 200, h: 100 };
  assert.deepEqual(resizeBox(box, 'se', 50, 20, 20), { x: 0, y: 0, w: 250, h: 120 });
  assert.deepEqual(resizeBox(box, 'nw', 300, 10, 20), { x: 180, y: 10, w: 20, h: 90 });
  assert.deepEqual(resizeBox(box, 'e', 10, 99, 20), { x: 0, y: 0, w: 210, h: 100 });
  assert.deepEqual(resizeBox(box, 'se', 100, 0, 20, true), { x: 0, y: 0, w: 300, h: 150 });
  assert.deepEqual(resizeBox(box, 'e', 100, 0, 20, true), { x: 0, y: 0, w: 300, h: 100 });
});
