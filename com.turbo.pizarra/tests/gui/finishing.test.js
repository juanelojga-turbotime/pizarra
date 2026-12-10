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
import { TIPS, tipsFor, tipText, seenTips, markTipsSeen, showTips, TIPS_KEY, OLD_TIPS_KEY } from '../../gui/ui/tips.js';
import { exportChoices } from '../../gui/ui/export.js';
import { boardMenuItems } from '../../gui/ui/menu.js';
import { pinch, toBoard, wheel } from '../../gui/canvas/camera.js';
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

const memStore = (entries = []) => {
  const mem = new Map(entries);
  return { mem, getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
};
const tip = (id) => TIPS.find((x) => x.id === id);

test('three tips for those who can edit, "move around" for a viewer, none once seen', () => {
  assert.deepEqual(tipsFor('editor').map((x) => x.id), ['sticky', 'move', 'pana']);
  assert.deepEqual(tipsFor('admin', new Set()).map((x) => x.id), ['sticky', 'move', 'pana']);
  assert.deepEqual(tipsFor('viewer').map((x) => x.id), ['move']);
  assert.deepEqual(tipsFor('group_manager').map((x) => x.id), ['sticky', 'move', 'pana']);
  assert.equal(toolForKey('s', 'group_manager'), 'sticky');
  assert.deepEqual(tipsFor('editor', new Set(['sticky', 'move', 'pana'])), []);
  assert.deepEqual(tipsFor('editor', ['move']).map((x) => x.id), ['sticky', 'pana']);
  assert.equal(TIPS_KEY, 'whiteboard.tips.v1');
});

test('the two new tips in the three languages: ⌘ or Ctrl by platform, the board named (spec #178)', () => {
  const name = 'Sprint 14 retro';
  assert.equal(tipText(t, tip('move'), { mac: true }), 'Hold Space and drag to move. Pinch or ⌘ + scroll to zoom.');
  assert.equal(tipText(t, tip('move'), { mac: false }), 'Hold Space and drag to move. Pinch or Ctrl + scroll to zoom.');
  assert.equal(tipText(t, tip('pana'), { board: name }),
    'Ask your Pana in chat to change this board. Name it, for example: "Add retro columns to Sprint 14 retro."');
  for (const lang of ['en', 'es', 'pt']) {
    const tl = makeT(lang);
    const mac = tipText(tl, tip('move'), { mac: true });
    const pc = tipText(tl, tip('move'), { mac: false });
    assert.match(mac, /⌘/, lang);
    assert.doesNotMatch(mac, /Ctrl/, lang);
    assert.match(pc, /Ctrl/, lang);
    assert.doesNotMatch(pc, /⌘/, lang);
    const pana = tipText(tl, tip('pana'), { board: name });
    assert.ok(pana.includes(name), lang);
    assert.doesNotMatch(mac + pana, /\{\w+\}/, `${lang}: nothing left unfilled`);
    if (lang !== 'en') {
      assert.notEqual(mac, tipText(t, tip('move'), { mac: true }), `${lang} is translated`);
      assert.notEqual(pana, tipText(t, tip('pana'), { board: name }), `${lang} is translated`);
    }
  }
});

test('⌘ + wheel zooms, the same as Ctrl + wheel (issue #131)', () => {
  const cam = { x: 0, y: 0, zoom: 1 };
  assert.deepEqual(wheel(cam, { deltaY: -100, metaKey: true }, 50, 50), wheel(cam, { deltaY: -100, ctrlKey: true }, 50, 50));
  assert.ok(wheel(cam, { deltaY: -100, metaKey: true }, 50, 50).zoom > 1);
});

test('seen tips are kept one by one, as a list of ids', () => {
  const store = memStore();
  assert.deepEqual([...seenTips(store)], []);
  markTipsSeen(['move'], store);
  assert.equal(store.mem.get(TIPS_KEY), '["move"]');
  markTipsSeen(['pana', 'sticky'], store);
  assert.equal(store.mem.get(TIPS_KEY), '["sticky","move","pana"]');
  assert.deepEqual([...seenTips(store)].sort(), ['move', 'pana', 'sticky']);
  // A broken value counts as nothing seen; unknown ids are dropped.
  assert.deepEqual([...seenTips(memStore([[TIPS_KEY, '{oops']]))], []);
  assert.deepEqual([...seenTips(memStore([[TIPS_KEY, '["move","later"]']]))], ['move']);
  // Closed storage: nothing seen, nothing thrown.
  assert.deepEqual([...seenTips({ getItem() { throw new Error('closed'); } })], []);
  assert.doesNotThrow(() => markTipsSeen(['move'], { getItem: () => null, setItem() { throw new Error('full'); } }));
});

test('the old value "done" means every tip was seen', () => {
  const store = memStore([[TIPS_KEY, 'done']]);
  assert.deepEqual(tipsFor('admin', seenTips(store)), []);
});

test('tips closed under the old Pizarra key stay closed, and the key moves', () => {
  const store = memStore([[OLD_TIPS_KEY, 'done']]);
  assert.deepEqual(tipsFor('editor', seenTips(store)), []);
  assert.equal(store.mem.get(TIPS_KEY), '["sticky","move","pana"]');
  assert.equal(store.mem.has(OLD_TIPS_KEY), false);
});

test('tips closed under the old key stay closed when the store is full', () => {
  const store = memStore([[OLD_TIPS_KEY, 'done']]);
  store.setItem = () => { throw new Error('full'); };
  assert.deepEqual(tipsFor('editor', seenTips(store)), []);
  assert.equal(store.mem.get(OLD_TIPS_KEY), 'done');
});

// showTips with a small stand-in for the DOM: enough for h(), the Popover
// calls and the buttons' clicks.
function fakeDom() {
  const made = [];
  class El {
    constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.on = {}; this.dataset = {}; made.push(this); }
    append(...c) { this.children.push(...c); }
    replaceChildren(...c) { this.children = c; }
    setAttribute(k, v) { this.attrs[k] = v; if (k.startsWith('data-')) this.dataset[k.slice(5)] = v; }
    addEventListener(type, fn) { this.on[type] = fn; }
    removeEventListener() {}
    remove() { this.removed = true; }
    showPopover() {} hidePopover() {} blur() {}
    get textContent() { return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  }
  const doc = {
    createElement: (tag) => new El(tag),
    createTextNode: (s) => s,
    body: new El('body'),
  };
  return { doc, made, El };
}
function withDom(fn) {
  const { doc, made } = fakeDom();
  const saved = { document: globalThis.document, window: globalThis.window };
  globalThis.document = doc;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  try { return fn({ made, body: doc.body }); } finally {
    globalThis.document = saved.document;
    globalThis.window = saved.window;
  }
}
const shownTip = (body) => body.children.filter((p) => !p.removed).map((p) => p.dataset.tip ?? p.attrs['data-tip']).pop();
const anchor = () => ({});

test('a tip counts as seen as soon as it shows, without "Got it"; seen tips do not come back', () => {
  withDom(({ body }) => {
    const store = memStore();
    const tips = showTips({ t, role: 'editor', board: 'Retro', anchor, store, mac: true });
    assert.equal(shownTip(body), 'sticky');
    assert.equal(store.mem.get(TIPS_KEY), '["sticky"]');
    tips.close(); // left the board with the tip open
    assert.equal(store.mem.get(TIPS_KEY), '["sticky"]');
    const again = showTips({ t, role: 'editor', board: 'Retro', anchor, store, mac: true });
    assert.equal(shownTip(body), 'move', 'the first tip does not come back');
    assert.equal(store.mem.get(TIPS_KEY), '["sticky","move"]');
    again.close();
  });
});

test('"Got it" closes the rest and marks them seen', () => {
  withDom(({ body, made }) => {
    const store = memStore();
    showTips({ t, role: 'editor', board: 'Retro', anchor, store, mac: false });
    const got = made.find((el) => el.tag === 'button' && el.textContent === 'Got it');
    got.on.click();
    assert.equal(store.mem.get(TIPS_KEY), '["sticky","move","pana"]');
    showTips({ t, role: 'admin', anchor, store });
    assert.equal(shownTip(body), undefined, 'no tips once closed');
  });
});

test('Escape closes the rest and marks them seen', () => {
  withDom(({ body }) => {
    const store = memStore();
    showTips({ t, role: 'editor', anchor, store, mac: false });
    const pop = body.children.find((p) => !p.removed);
    pop.on.keydown({ key: 'Escape', preventDefault() {} });
    assert.equal(store.mem.get(TIPS_KEY), '["sticky","move","pana"]');
  });
});

test('a Viewer who saw only "move" later gets the two editor tips, once', () => {
  withDom(({ body, made }) => {
    const store = memStore();
    showTips({ t, role: 'viewer', anchor, store }).close();
    assert.equal(store.mem.get(TIPS_KEY), '["move"]');
    const second = showTips({ t, role: 'editor', board: 'Sprint 14', anchor, store, mac: false });
    assert.equal(shownTip(body), 'sticky');
    const count = made.filter((el) => el.tag === 'p' && /^Tip 1 of/.test(el.textContent)).pop();
    assert.equal(count.textContent, 'Tip 1 of 2');
    made.filter((el) => el.tag === 'button' && el.textContent === 'Next').pop().on.click();
    assert.equal(shownTip(body), 'pana');
    assert.ok(body.children.filter((p) => !p.removed).pop().textContent.includes('"Add retro columns to Sprint 14."'));
    assert.equal(store.mem.get(TIPS_KEY), '["sticky","move","pana"]');
    second.close();
    showTips({ t, role: 'editor', anchor, store });
    assert.equal(shownTip(body), undefined);
  });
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
