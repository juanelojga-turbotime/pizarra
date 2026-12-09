// Step 12: the shortcut table, PNG export's maths, the hidden list, the tips,
// pinch zoom and the export dialog's choices. The parts with no DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeT } from '../../gui/i18n.js';
import { SHORTCUTS, shortcutsFor, toolForKey, keyOfTool } from '../../gui/ui/help.js';
import { TOOLS } from '../../gui/ui/toolbar.js';
import { exportBounds, exportScale, fileName } from '../../gui/png.js';
import { mirrorOrder, mirrorName } from '../../gui/ui/mirror.js';
import { tipsFor, tipsSeen, TIPS_KEY, OLD_TIPS_KEY } from '../../gui/ui/tips.js';
import { exportChoices } from '../../gui/ui/export.js';
import { boardMenuItems } from '../../gui/ui/menu.js';
import { pinch, toBoard } from '../../gui/canvas/camera.js';
import {
  EXPORT_MARGIN, EXPORT_MAX_SIDE, EXPORT_MAX_PIXELS, MIRROR_MAX, ZOOM_MAX,
} from '../../gui/limits.js';

const t = makeT('en');
const es = makeT('es');
const plain = (s) => ({ s, marks: [] });

// ---- the shortcut table ----

test('the toolbar takes its letters from the shortcut table', () => {
  for (const tool of TOOLS) assert.equal(tool.key, keyOfTool(tool.id), tool.id);
  assert.equal(TOOLS.find((x) => x.id === 'table').key, null);
  assert.equal(toolForKey('s', 'editor'), 'sticky');
  assert.equal(toolForKey('S', 'admin'), 'sticky');
  assert.equal(toolForKey('s', 'viewer'), null);
  assert.equal(toolForKey('h', 'viewer'), 'hand');
  assert.equal(toolForKey('q', 'owner'), null);
});

test('the panel shows what a role can use, Cmd on a Mac', () => {
  const viewer = shortcutsFor(t, 'viewer').map((r) => r.id);
  assert.deepEqual(viewer, ['hand', 'fit', 'help']);
  const editor = shortcutsFor(t, 'editor');
  assert.equal(editor.length, SHORTCUTS.length);
  assert.deepEqual(editor.find((r) => r.id === 'undo').keys, ['Ctrl', 'Z']);
  assert.deepEqual(shortcutsFor(t, 'owner', true).find((r) => r.id === 'lock').keys, ['Cmd', 'Shift', 'L']);
  assert.equal(editor.find((r) => r.id === 'table').button, true);
  assert.equal(shortcutsFor(es, 'editor').find((r) => r.id === 'help').label, 'Este panel');
});

test('every key the board binds is in the shortcut table', () => {
  // The keys bound in ui/board.js, tools/select.js and tools/table.js.
  const bound = ['V', 'H', 'S', 'T', 'R', 'O', 'D', 'A', 'F', 'Esc', 'Shift 1', 'Mod Z', 'Mod Shift Z', 'Mod C',
    'Mod V', 'Mod D', 'Mod Shift L', 'Mod A', '←↑↓→', 'Delete', 'Enter', 'Mod Enter', '?'];
  const table = new Set(SHORTCUTS.filter((s) => s.keys).map((s) => s.keys.join(' ')));
  for (const k of bound) assert.ok(table.has(k), k);
  // And the board's key handler sends "?" to the panel.
  const board = readFileSync(fileURLToPath(new URL('../../gui/ui/board.js', import.meta.url)), 'utf8');
  assert.match(board, /e\.key === '\?'\) \{ e\.preventDefault\(\); help\(\)/);
});

// ---- PNG export ----

test('the export box holds every element, the room for section names, and the margin', () => {
  const els = [
    { id: 'a', type: 'sticky', x: 0, y: 0, w: 200, h: 200 },
    { id: 's', type: 'section', x: 100, y: 300, w: 400, h: 300 },
    { id: 'r', type: 'arrow' },
  ];
  const box = exportBounds(els, (el) => (el.type === 'arrow' ? { x: -50, y: 10, w: 10, h: 10 } : el));
  assert.equal(box.x, -50 - EXPORT_MARGIN);
  assert.equal(box.y, -EXPORT_MARGIN);
  assert.equal(box.w, 550 + 2 * EXPORT_MARGIN);
  assert.equal(box.h, 600 + 2 * EXPORT_MARGIN);
  // A section at the top gets room above it for its name.
  const top = exportBounds([els[1]], (el) => el);
  assert.ok(top.y < 300 - EXPORT_MARGIN - 18, top.y);
  assert.equal(exportBounds([], (el) => el), null);
});

test('a picture past the size limits is made smaller to fit', () => {
  assert.deepEqual(exportScale(1000, 500, 2), { scale: 2, width: 2000, height: 1000, shrunk: false });
  const side = exportScale(20000, 100, 1);
  assert.ok(side.shrunk);
  assert.ok(side.width <= EXPORT_MAX_SIDE);
  const wide = exportScale(10000, 10000, 2);
  assert.ok(wide.shrunk);
  assert.ok(wide.width <= EXPORT_MAX_SIDE && wide.height <= EXPORT_MAX_SIDE);
  const area = exportScale(16384, 16384, 1);
  assert.ok(area.shrunk);
  assert.ok(area.width * area.height <= EXPORT_MAX_PIXELS);
  assert.ok(area.width * area.height > EXPORT_MAX_PIXELS * 0.99);
});

test('the file is named after the board', () => {
  assert.equal(fileName('Sprint 14 retro'), 'Sprint 14 retro.png');
  assert.equal(fileName('Q3: plan / risks?'), 'Q3- plan - risks.png');
  assert.equal(fileName('  ..hidden  '), 'hidden.png');
  assert.equal(fileName(''), 'Whiteboard.png');
  assert.equal(fileName('x'.repeat(300)).length, 104);
  assert.equal(fileName('Retro de diseño 🎨'), 'Retro de diseño 🎨.png');
});

test('export: the board menu item is on once the board passes onExport', () => {
  const item = boardMenuItems(t, 'editor', { exportReady: true }).find((i) => i.value === 'export');
  assert.equal(item.label, 'Export as PNG');
  assert.equal(item.disabled, undefined);
});

test('export: selection and section are open only when there is one', () => {
  const none = exportChoices(t, { selected: 0, sections: [] });
  assert.deepEqual(none.map((c) => [c.value, c.disabled]), [['board', false], ['selection', true], ['section', true]]);
  const some = exportChoices(t, { selected: 2, sections: [{ id: 's', name: 'Went well' }] });
  assert.deepEqual(some.map((c) => c.disabled), [false, false, false]);
  assert.match(some[1].hint, /^2 selected/);
});

// ---- the hidden list ----

test('the hidden list goes top to bottom, then left to right, at most MIRROR_MAX', () => {
  const els = [
    { id: 'c', x: 300, y: 0 }, { id: 'a', x: 0, y: 0 }, { id: 'b', x: 0, y: 200 }, { id: 'd', x: 100, y: 0 },
  ];
  assert.deepEqual(mirrorOrder(els).map((e) => e.id), ['a', 'd', 'c', 'b']);
  const many = Array.from({ length: MIRROR_MAX + 50 }, (_, i) => ({ id: `e${i}`, x: 0, y: i }));
  assert.equal(mirrorOrder(many).length, MIRROR_MAX);
});

test('each item says the type, the text, the author and the section', () => {
  const sec = { id: 's', type: 'section', name: 'Went well', x: 0, y: 0, w: 500, h: 500 };
  const sticky = { id: 'a', type: 'sticky', text: plain('Fast reviews\nfor everyone'), author_name: 'Marta', show_author: true };
  const box = { id: 'b', type: 'rect', text: plain(''), locked: true };
  const arrow = { id: 'r', type: 'arrow', from_id: 'a', to_id: null, label: plain('next') };
  const ctx = { author: (el) => el.author_name || '', sectionOf: (el) => (el.id === 'a' ? sec : null),
    get: (id) => ({ a: sticky, s: sec }[id]) };
  assert.equal(mirrorName(t, sticky, ctx), 'Sticky: Fast reviews / for everyone, by Marta, in section Went well');
  assert.equal(mirrorName(t, box, ctx), 'Rectangle, locked');
  assert.equal(mirrorName(t, sec, ctx), 'Section: Went well');
  assert.equal(mirrorName(t, arrow, ctx), 'Arrow from Fast reviews / for everyone to nothing, label next');
  assert.equal(mirrorName(t, { id: 't', type: 'table', row_ids: [1, 2], col_ids: [1, 2, 3] }, ctx),
    'Table, 2 rows by 3 columns');
  assert.equal(mirrorName(es, sticky, ctx), 'Nota: Fast reviews / for everyone, de Marta, en la sección Went well');
});

// ---- the tips ----

test('three tips for those who can edit, "move around" for a viewer, none once seen', () => {
  assert.deepEqual(tipsFor('editor', false).map((x) => x.id), ['sticky', 'move', 'pana']);
  assert.deepEqual(tipsFor('admin', false).map((x) => x.id), ['sticky', 'move', 'pana']);
  assert.deepEqual(tipsFor('viewer', false).map((x) => x.id), ['move']);
  assert.deepEqual(tipsFor('group_manager', false).map((x) => x.id), ['sticky', 'move', 'pana']);
  assert.equal(toolForKey('s', 'group_manager'), 'sticky');
  assert.deepEqual(tipsFor('editor', true), []);
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(tipsSeen(store), false);
  store.setItem(TIPS_KEY, 'done');
  assert.equal(tipsSeen(store), true);
  assert.equal(tipsSeen({ getItem() { throw new Error('closed'); } }), false);
  assert.equal(TIPS_KEY, 'whiteboard.tips.v1');
});

test('tips closed under the old Pizarra key stay closed, and the key moves', () => {
  const mem = new Map([[OLD_TIPS_KEY, 'done']]);
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  assert.equal(tipsSeen(store), true);
  assert.equal(mem.get(TIPS_KEY), 'done');
  assert.equal(mem.has(OLD_TIPS_KEY), false);
});

test('tips closed under the old key stay closed when the store is full', () => {
  const mem = new Map([[OLD_TIPS_KEY, 'done']]);
  const store = { getItem: (k) => mem.get(k) ?? null, setItem() { throw new Error('full'); }, removeItem: (k) => mem.delete(k) };
  assert.equal(tipsSeen(store), true);
  assert.equal(mem.get(OLD_TIPS_KEY), 'done');
});

// ---- pinch ----

test('two fingers spreading zoom in on the point between them', () => {
  const cam = { x: 100, y: 50, zoom: 1 };
  const mid = toBoard(cam, 200, 200);
  const next = pinch(cam, [150, 200], [250, 200], [100, 200], [300, 200]);
  assert.equal(next.zoom, 2);
  assert.deepEqual(toBoard(next, 200, 200), mid);
  // Moving both fingers the same way pans.
  const moved = pinch(cam, [150, 200], [250, 200], [160, 220], [260, 220]);
  assert.equal(moved.zoom, 1);
  assert.deepEqual([moved.x, moved.y], [90, 30]);
  // Never past the zoom limits.
  assert.equal(pinch(cam, [0, 0], [1, 0], [0, 0], [100, 0]).zoom, ZOOM_MAX);
});
