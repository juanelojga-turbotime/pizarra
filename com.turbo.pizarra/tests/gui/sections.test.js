// Sections and the lock (step 6): the frame and name geometry, what moves with
// a section, hit testing on the border and the name, the menu, and the order
// sections are drawn in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameBox, onBorder, centreInside, fitName } from '../../gui/canvas/draw/section.js';
import { newSection, sectionBox, sectionAround, contentsOf } from '../../gui/tools/section.js';
import { movedArrow } from '../../gui/tools/arrow.js';
import { hitTest } from '../../gui/tools/select.js';
import { drawOrder } from '../../gui/canvas/scene.js';
import { SpatialGrid } from '../../gui/canvas/grid.js';
import { makeStore } from '../../gui/store.js';
import { menuItems } from '../../gui/ui/options.js';
import { makeT } from '../../gui/i18n.js';
import {
  SECTION_W, SECTION_H, SECTION_MIN, SECTION_PAD, SECTION_NAME_PX, SECTION_NAME_GAP_PX, SECTION_NAME_PAD_PX,
} from '../../gui/limits.js';

const frame = (fields = {}) => ({ id: 's', type: 'section', x: 0, y: 0, w: 600, h: 400, z: 'a0', locked: false, name: 'Ideas', color: 'blue', ...fields });
const sticky = (fields) => ({ type: 'sticky', w: 200, h: 200, z: 'a1', locked: false, ...fields });
const arrow = (fields) => ({ type: 'arrow', z: 'a2', locked: false, from_id: null, to_id: null, from_anchor: null, to_anchor: null,
  from_point: null, to_point: null, ...fields });

test('a new section: a click places 600 by 400 centred; a drag draws the frame, never under the minimum', () => {
  assert.deepEqual(sectionBox(100, 100, null, null), { x: 100 - SECTION_W / 2, y: 100 - SECTION_H / 2, w: SECTION_W, h: SECTION_H });
  assert.deepEqual(sectionBox(500, 400, 100, 100), { x: 100, y: 100, w: 400, h: 300 });
  assert.deepEqual(sectionBox(0, 0, 10, 10), { x: 0, y: 0, w: SECTION_MIN, h: SECTION_MIN });
  const store = makeStore();
  const el = newSection(store, { x: 0.4, y: 1.6, w: 300, h: 200 }, 'teal');
  assert.deepEqual({ ...el, id: 'x', z: 'z' }, { id: 'x', type: 'section', x: 0, y: 2, w: 300, h: 200, z: 'z', locked: false, name: '', color: 'teal' });
});

test('"Create section" leaves room around the selection', () => {
  assert.deepEqual(sectionAround([{ x: 0, y: 0, w: 200, h: 200 }, { x: 300, y: 50, w: 200, h: 200 }]),
    { x: -SECTION_PAD, y: -SECTION_PAD, w: 500 + 2 * SECTION_PAD, h: 250 + 2 * SECTION_PAD });
});

test('the name sits above the top-left corner at a fixed screen size', () => {
  const h1 = SECTION_NAME_PX + 2 * SECTION_NAME_PAD_PX;
  const b = nameBox(frame(), 1, 60);
  assert.deepEqual(b, { x: 0, y: -h1 - SECTION_NAME_GAP_PX, w: 60 + 2 * SECTION_NAME_PAD_PX, h: h1 });
  // At 50% the same screen size is twice as big in board units.
  const half = nameBox(frame(), 0.5, 60);
  assert.equal(half.h, 2 * h1);
  assert.equal(half.w, 2 * b.w);
  // An empty name is still wide enough to double-click; a long one stops at the frame's width.
  assert.equal(nameBox(frame(), 1, 0).w, SECTION_NAME_PX * 3 + 2 * SECTION_NAME_PAD_PX);
  assert.equal(nameBox(frame({ w: 120 }), 1, 900).w, 120);
  const measure = (s) => s.length * 10;
  assert.equal(fitName('Ideas', 100, measure), 'Ideas');
  assert.equal(fitName('A very long section name', 100, measure), 'A very lo…');
});

test('a section is hit on its border and its name, not inside, and what sits on it wins', () => {
  const els = [frame(), sticky({ id: 'k', x: 100, y: 100 })];
  const store = { get: (id) => els.find((e) => e.id === id) || null };
  const grid = new SpatialGrid();
  for (const el of els) grid.set(el.id, { x: el.x, y: el.y, w: el.w, h: el.h });
  const sections = { list: () => [els[0]], nameBox: (el) => nameBox(el, 1, 40) };
  const at = (x, y, tol = 0) => hitTest(store, grid, x, y, tol, null, 6, sections)?.id || null;
  assert.equal(at(300, 350), null, 'inside the frame, the board is reached');
  assert.equal(at(150, 150), 'k', 'a sticky on the section');
  assert.equal(at(2, 200), 's', 'the left border');
  assert.equal(at(598, 395), 's', 'near the bottom-right corner');
  assert.equal(at(10, -10), 's', 'the name');
  assert.equal(at(200, -10), null, 'beside the name');
  assert.equal(at(-5, 200), 's', 'just outside the border, within reach');
  assert.equal(at(-10, 200), null);
});

test('sections are drawn first, then the rest, each by z', () => {
  const els = [sticky({ id: 'a', z: 'a0' }), frame({ id: 'b', z: 'a5' }), frame({ id: 'c', z: 'a1' }), sticky({ id: 'd', z: 'Zz' })];
  assert.deepEqual(els.sort(drawOrder).map((e) => e.id), ['c', 'b', 'd', 'a']);
});

test('what moves with a section: elements whose centre is inside, and free arrow ends inside', () => {
  const s = frame();
  const els = [
    s,
    sticky({ id: 'in', x: 100, y: 100 }),
    sticky({ id: 'half', x: 450, y: 100 }),      // centre at 550: in
    sticky({ id: 'out', x: 520, y: 100 }),       // centre at 620: out
    sticky({ id: 'locked', x: 10, y: 10, locked: true }),
    sticky({ id: 'held', x: 20, y: 20 }),
    frame({ id: 'other', x: 50, y: 50, w: 100, h: 100 }),
    arrow({ id: 'both', from_point: [10, 10], to_point: [20, 20] }),
    arrow({ id: 'half-free', from_point: [10, 10], to_point: [900, 900] }),
    arrow({ id: 'attached', from_id: 'in', to_id: 'out' }),
  ];
  const c = contentsOf([s], els, (el) => el, (el) => el.locked || el.id === 'held');
  assert.deepEqual([...c.ids].sort(), ['both', 'half', 'half-free', 'in']);
  assert.deepEqual([...c.ends.get('half-free')], ['from']);
  assert.deepEqual([...c.ends.get('both')].sort(), ['from', 'to']);
  assert.equal(contentsOf([], els, (el) => el).ids.size, 0);
  // Only the ends inside move.
  assert.deepEqual(movedArrow(els[8], 5, 5, true, c.ends.get('half-free')), { from_point: [15, 15] });
  assert.deepEqual(movedArrow(els[8], 5, 5), { from_point: [15, 15], to_point: [905, 905] });
});

test('the menu: Lock and Create section; Unlock, Duplicate and Copy when all is locked; no Create section with a section', () => {
  const t = makeT('en');
  const values = (els) => menuItems(t, els).filter((i) => i.value).map((i) => i.value);
  assert.deepEqual(values([sticky({ id: 'a' })]), ['duplicate', 'copy', 'front', 'back', 'lock', 'section', 'delete']);
  assert.deepEqual(values([frame()]), ['duplicate', 'copy', 'front', 'back', 'lock', 'delete']);
  assert.deepEqual(values([frame({ locked: true }), sticky({ id: 'a', locked: true })]), ['unlock', 'duplicate', 'copy']);
  assert.deepEqual(values([sticky({ id: 'a', locked: true }), sticky({ id: 'b' })]), ['duplicate', 'copy', 'front', 'back', 'lock', 'section', 'delete']);
  assert.equal(menuItems(makeT('es'), [frame({ locked: true })])[0].label, 'Desbloquear');
  assert.equal(menuItems(t, [sticky({ id: 'a' })]).find((i) => i.value === 'section').label, 'Create section');
});
