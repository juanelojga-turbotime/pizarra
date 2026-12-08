// Issue #41: the board's floating parts cover nothing. The handle points the
// overlay draws (and the board keeps its controls off), when a control covers
// a handle, and the box the options bar keeps clear of over a section's name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { handlePoints } from '../../gui/canvas/overlay.js';
import { covers, HANDLE_CLEARANCE } from '../../gui/ui/clear.js';
import { clearBox } from '../../gui/ui/options.js';
import { nameBox } from '../../gui/canvas/draw/section.js';

const store = (...els) => ({ get: (id) => els.find((e) => e.id === id) });
const state = (el, more = {}) => ({ selection: new Set([el.id]), store: store(el), canEdit: true, drag: null, editing: false, ...more });
const cam = { x: 0, y: 0, zoom: 1 };
const shape = { id: 'a', type: 'rect', x: 100, y: 50, w: 200, h: 100, locked: false };

test('a shape has eight resize handles, at its corners and sides, in screen pixels', () => {
  const pts = handlePoints({ x: 50, y: 0, zoom: 2 }, state(shape));
  assert.equal(pts.length, 8);
  assert.ok(pts.every((p) => p.kind === 'resize'));
  assert.deepEqual([pts[2].x, pts[2].y], [(300 - 50) * 2, 50 * 2]); // the top-right corner
});

test('a sticky has its side handle; an arrow its two ends', () => {
  const st = { id: 's', type: 'sticky', x: 0, y: 0, w: 200, h: 200, locked: false };
  assert.deepEqual(handlePoints(cam, state(st)).map((p) => [p.kind, p.x, p.y]), [['side', 200, 100]]);
  const ar = { id: 'r', type: 'arrow', locked: false };
  const arrowGeo = () => ({ points: [[0, 0], [50, 0], [50, 80]] });
  assert.deepEqual(handlePoints(cam, state(ar, { arrowGeo })).map((p) => [p.kind, p.x, p.y]), [['end', 0, 0], ['end', 50, 80]]);
});

test('no handles: locked, two selected, dragging, editing or no right to edit', () => {
  assert.deepEqual(handlePoints(cam, state({ ...shape, locked: true })), []);
  assert.deepEqual(handlePoints(cam, state(shape, { canEdit: false })), []);
  assert.deepEqual(handlePoints(cam, state(shape, { editing: true })), []);
  assert.deepEqual(handlePoints(cam, state(shape, { drag: { ids: new Set(['a']), dx: 0, dy: 0 } })), []);
  const two = { ...state(shape), selection: new Set(['a', 'b']) };
  assert.deepEqual(handlePoints(cam, two), []);
});

test('a resized shape has its handles where it is shown', () => {
  const pts = handlePoints(cam, state(shape), (el) => ({ ...el, w: 400 }));
  assert.equal(pts[2].x, 500);
});

test('a control covers a handle under it or within the clearance', () => {
  const members = { left: 700, top: 12, right: 800, bottom: 48 };
  assert.equal(covers(members, [{ x: 750, y: 30 }]), true);
  assert.equal(covers(members, [{ x: 700 - HANDLE_CLEARANCE, y: 30 }]), true);
  assert.equal(covers(members, [{ x: 700 - HANDLE_CLEARANCE - 1, y: 30 }]), false);
  assert.equal(covers(members, [{ x: 750, y: 48 + HANDLE_CLEARANCE + 1 }]), false);
  assert.equal(covers(members, []), false);
});

test("the options bar keeps clear of a section's name, above its frame", () => {
  const sec = { id: 's', type: 'section', x: 0, y: 100, w: 600, h: 400, name: 'Ideas' };
  const nb = (el) => nameBox(el, 1, 40);
  const b = clearBox([sec], (e) => e, nb);
  assert.ok(b.y < sec.y, 'the box starts above the frame');
  assert.equal(b.y, nb(sec).y);
  assert.equal(b.y + b.h, sec.y + sec.h);
  // Other elements and a missing nameBox keep the plain box.
  assert.deepEqual(clearBox([shape], (e) => e, nb), { x: 100, y: 50, w: 200, h: 100 });
  assert.equal(clearBox([sec]).y, 100);
});

test('toasts on the board rise above the bottom bar, and a yielded control lets clicks through', () => {
  const css = readFileSync(fileURLToPath(new URL('../../gui/app.css', import.meta.url)), 'utf8');
  assert.match(css, /body\.screen-board \.pana-toast-region \{[^}]*--board-toast-lift/);
  assert.match(css, /\.board-yield \{[^}]*pointer-events: none/);
});
