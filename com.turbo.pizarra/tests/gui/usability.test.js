// Issue #45: six usability ideas from the UAT of 8 Dec 2026. The parts with no DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeT } from '../../gui/i18n.js';
import { toolAfterEscape } from '../../gui/tools/sticky.js';
import { menuItems, emptyMenuItems } from '../../gui/ui/options.js';
import { boardMenuItems } from '../../gui/ui/menu.js';
import { tipParts, TIPS } from '../../gui/ui/tips.js';
import { tableGeometry, headerBand, drawTable } from '../../gui/canvas/draw/table.js';
import { makeLayoutCache } from '../../gui/text/layout.js';
import en from '../../gui/strings/en.js';
import es from '../../gui/strings/es.js';

const t = makeT('en');
const tEs = makeT('es');
const sticky = (fields = {}) => ({ id: 'a', type: 'sticky', x: 0, y: 0, w: 200, h: 200, z: 'a1', locked: false, ...fields });

// ---- 1. one Escape leaves the sticky tool ----

test('Escape in a sticky made with the sticky tool goes back to Select', () => {
  assert.equal(toolAfterEscape('sticky', 'sticky'), 'select');
  // Other tools and other elements keep the tool as it is.
  assert.equal(toolAfterEscape('select', 'sticky'), 'select');
  assert.equal(toolAfterEscape('sticky', 'text'), 'sticky');
  assert.equal(toolAfterEscape('text', 'text'), 'text');
});

// ---- 2. Duplicate, Copy and Paste in the menus ----

test('the element menu starts with Duplicate and Copy, with their keys', () => {
  const items = menuItems(t, [sticky()], 'Ctrl');
  assert.equal(items[0].value, 'duplicate');
  assert.equal(items[0].label, 'Duplicate (Ctrl+D)');
  assert.equal(items[1].value, 'copy');
  assert.equal(items[1].label, 'Copy (Ctrl+C)');
  assert.equal(items[2].type, 'divider');
  assert.equal(menuItems(t, [sticky()], 'Cmd')[0].label, 'Duplicate (Cmd+D)');
  assert.equal(menuItems(tEs, [sticky()], 'Ctrl')[1].label, 'Copiar (Ctrl+C)');
});

test('arrows keep Edit label and the styles first, then Duplicate and Copy', () => {
  const arrow = { id: 'x', type: 'arrow', locked: false, z: 'a2' };
  const values = menuItems(t, [arrow], 'Ctrl').filter((i) => i.value).map((i) => i.value);
  assert.deepEqual(values.slice(0, 5), ['label', 'straight', 'elbow', 'duplicate', 'copy']);
});

test('a locked selection still offers Duplicate and Copy after Unlock', () => {
  const items = menuItems(t, [sticky({ locked: true })], 'Ctrl').filter((i) => i.value);
  assert.deepEqual(items.map((i) => i.value), ['unlock', 'duplicate', 'copy']);
});

test('a viewer\'s element menu holds Copy alone: the rest would change the board', () => {
  assert.deepEqual(menuItems(t, [sticky()], 'Ctrl', false), [{ label: 'Copy (Ctrl+C)', value: 'copy' }]);
  assert.deepEqual(menuItems(t, [sticky({ locked: true })], 'Ctrl', false).map((i) => i.value), ['copy']);
  assert.ok(menuItems(t, [sticky()], 'Ctrl').some((i) => i.value === 'delete'));
});

test('a right-click on empty board offers Paste only when there is something to paste', () => {
  assert.deepEqual(emptyMenuItems(t, { canPaste: true }), [{ label: 'Paste', value: 'paste' }]);
  assert.deepEqual(emptyMenuItems(tEs, { canPaste: true }), [{ label: 'Pegar', value: 'paste' }]);
  assert.deepEqual(emptyMenuItems(t, { canPaste: false }), []);
  assert.deepEqual(emptyMenuItems(t), []);
});

// ---- 3. back to the board list ----

test('"All boards" is the first item of the board menu, for every role', () => {
  for (const role of ['admin', 'owner', 'editor', 'viewer']) {
    const items = boardMenuItems(t, role);
    assert.deepEqual(items[0], { label: 'All boards', value: 'list' }, role);
    assert.equal(items[1].type, 'divider', role);
  }
  assert.equal(boardMenuItems(tEs, 'viewer')[0].label, 'Todas las pizarras');
});

// ---- 4. the "Locked" message ----

test('the "Locked" message exists in both languages', () => {
  assert.equal(t('lock.cannotMove'), 'Locked. Unlock it to move it.');
  assert.equal(tEs('lock.cannotMove'), 'Bloqueado. Desbloquéalo para moverlo.');
});

test('dragging a locked element says so once per drag', () => {
  // tools/select.js has a DOM; read its source for the one branch.
  const src = readFileSync(fileURLToPath(new URL('../../gui/tools/select.js', import.meta.url)), 'utf8');
  assert.match(src, /if \(!press\.saidLocked\) \{ press\.saidLocked = true; b\.say\?\.\('lock\.cannotMove'\); \}/);
});

// ---- 5. "press S" the same everywhere ----

test('the first tip shows the sticky key in a key cap, like the empty-board hint', () => {
  const tip = TIPS.find((x) => x.id === 'sticky');
  assert.equal(tip.key, 'S');
  assert.deepEqual(tipParts(t(tip.text), tip.key),
    ['Click the sticky tool, or press ', { kbd: 'S' }, ', then click the board and type.']);
  assert.deepEqual(tipParts(tEs(tip.text), tip.key),
    ['Haz clic en la herramienta de nota, o pulsa ', { kbd: 'S' }, ', luego haz clic en la pizarra y escribe.']);
  // A tip with no key is its text alone.
  assert.deepEqual(tipParts('Hold Space and drag.', undefined), ['Hold Space and drag.']);
  // No string writes the key in lower case.
  for (const table of [en, es]) {
    for (const [key, value] of Object.entries(table)) assert.doesNotMatch(value, /\b(press|pulsa) s\b/, key);
  }
});

test('key caps are at the secondary size, not the caption size', () => {
  const css = readFileSync(fileURLToPath(new URL('../../gui/app.css', import.meta.url)), 'utf8');
  const rule = css.slice(css.indexOf('.board-empty kbd, .help-keys kbd, .board-tip kbd {'));
  assert.match(rule.slice(0, rule.indexOf('}')), /font-size: var\(--pana-font-size-secondary\); font-weight: 600;/);
});

// ---- 6. the table's header row ----

const text = (s) => ({ s, marks: [] });
const table = (fields = {}) => ({
  id: 't1', type: 'table', x: 10, y: 20, w: 320, h: 72, z: 'a0', locked: false,
  row_ids: ['r1', 'r2'], col_ids: ['c1', 'c2'], col_widths: {}, cells: { 'r1:c1': text('Name') }, ...fields,
});
const tokens = { font: 'Inter', surface: 'S', border: 'B', borderStrong: 'BS', secondary: 'SEL', text: 'T', textSecondary: 'T2' };
const layout = makeLayoutCache(() => (s) => s.length * 10);

test('the header band is the first row, across the whole table', () => {
  const g = tableGeometry(table(), layout, tokens);
  assert.deepEqual(headerBand(g), { x: 10, y: 20, w: g.w, h: g.rows[0].h });
});

test('a table is drawn with its first row tinted and a strong line under it', () => {
  const fills = [];
  const ctx = {
    fillStyle: null, strokeStyle: null, lineWidth: 1,
    fillRect(x, y, w, h) { fills.push([this.fillStyle, x, y, w, h]); },
    strokeRect() {}, save() {}, restore() {}, fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    measureText: (s) => ({ width: s.length * 10 }), set font(v) {}, get font() { return ''; },
  };
  const el = table({ row_ids: ['r1', 'r2', 'r3'] });
  drawTable(ctx, el, 1, tokens, layout, { hideText: true });
  const g = tableGeometry(el, layout, tokens);
  assert.deepEqual(fills[0], ['S', g.x, g.y, g.w, g.h]);
  assert.deepEqual(fills[1], ['SEL', g.x, g.y, g.w, g.rows[0].h]);
  const rowLines = fills.filter((f) => f[3] === g.w && f[4] === 1);
  assert.deepEqual(rowLines.map((f) => f[0]), ['BS', 'B']);
});
