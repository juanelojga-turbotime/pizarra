// Issue #36: where the board's keys may come from (ui/keys.js). No DOM: the
// targets are stand-ins with tagName, closest() and a parent chain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardKeySource } from '../../gui/ui/keys.js';

// A tiny stand-in for an element: `matches` lists the selectors (as ui/keys.js
// writes them) that it matches.
function el(tagName, parent = null, matches = []) {
  const node = { tagName, parent, matches };
  node.closest = (sel) => {
    const parts = sel.split(',').map((s) => s.trim());
    for (let n = node; n; n = n.parent) if (n.matches.some((m) => parts.includes(m))) return n;
    return null;
  };
  return node;
}
const root = el('DIV', null, ['.board']);
root.contains = (n) => { for (let x = n; x; x = x.parent) if (x === root) return true; return false; };
const area = el('DIV', root, ['.board-area']);
const body = el('BODY');
const ctx = { area, root };
const key = (target, k = 's', more = {}) => ({ target, key: k, defaultPrevented: false, isComposing: false, ...more });

test('the board area gives every key to the board', () => {
  assert.equal(boardKeySource(key(area), ctx), 'area');
  assert.equal(boardKeySource(key(area, 'Enter'), ctx), 'area');
});

test('a button of the board gives its letters, Escape and arrows to the board', () => {
  const tool = el('BUTTON', el('DIV', root, ['.board-tools']));
  const zoomOut = el('BUTTON', el('DIV', root, ['.board-zoom']));
  const swatch = el('BUTTON', el('DIV', area, ['.board-options']));
  for (const b of [tool, zoomOut, swatch]) {
    for (const k of ['r', 'S', 'f', 'v', 'Escape', '!', 'z', 'Delete', 'ArrowLeft']) assert.equal(boardKeySource(key(b, k), ctx), 'button', k);
  }
});

test('a button keeps Enter, Space and Tab, and keys already used', () => {
  const tool = el('BUTTON', root);
  for (const k of ['Enter', ' ', 'Tab']) assert.equal(boardKeySource(key(tool, k), ctx), null, k);
  // A roving group's arrow keys: the group calls preventDefault first.
  assert.equal(boardKeySource(key(tool, 'ArrowRight', { defaultPrevented: true }), ctx), null);
  assert.equal(boardKeySource(key(tool, 's', { isComposing: true }), ctx), null);
});

test('a tip\'s buttons, in <body>, give their keys to the board', () => {
  const tip = el('DIV', body, ['.board-tip', '[role="dialog"]', '[popover]']);
  const got = el('BUTTON', tip);
  assert.equal(boardKeySource(key(got, 's'), ctx), 'button');
});

test('nothing focused: the board takes the key, unless a dialog is open', () => {
  assert.equal(boardKeySource(key(body), ctx), 'page');
  assert.equal(boardKeySource(key(el('HTML')), ctx), 'page');
  assert.equal(boardKeySource(key(body), { ...ctx, dialogOpen: true }), null);
});

test('text selected on the page keeps Ctrl or Cmd plus C and X; other keys still reach the board', () => {
  const tool = el('BUTTON', root);
  const sel = { ...ctx, pageText: true };
  for (const target of [body, tool]) {
    assert.equal(boardKeySource(key(target, 'c', { ctrlKey: true }), sel), null);
    assert.equal(boardKeySource(key(target, 'C', { metaKey: true }), sel), null);
    assert.equal(boardKeySource(key(target, 'x', { ctrlKey: true }), sel), null);
    assert.notEqual(boardKeySource(key(target, 'v', { ctrlKey: true }), sel), null);
    assert.notEqual(boardKeySource(key(target, 'c'), sel), null);
  }
  assert.notEqual(boardKeySource(key(body, 'c', { ctrlKey: true }), ctx), null);
  assert.equal(boardKeySource(key(area, 'c', { ctrlKey: true }), sel), 'area');
});

test('an open picker Popover keeps the keys of its opener and of the page; the area still gives them', () => {
  const tableTool = el('BUTTON', el('DIV', root, ['.board-tools']));
  const open = { ...ctx, dialogOpen: true };
  for (const k of ['r', 's', 'Escape']) {
    assert.equal(boardKeySource(key(tableTool, k), open), null, k);
    assert.equal(boardKeySource(key(body, k), open), null, k);
  }
  assert.equal(boardKeySource(key(area, 'r'), open), 'area');
});

test('text fields, editors, dialogs, menus and the hidden list keep their keys', () => {
  const editor = el('DIV', area, ['[contenteditable]']);
  const input = el('INPUT', area);
  const textarea = el('TEXTAREA', root);
  const dialogButton = el('BUTTON', el('DIALOG', body, ['dialog']));
  const inBoardDialog = el('BUTTON', el('DIV', root, ['[role="dialog"]:not(.board-tip)']));
  const menuItem = el('BUTTON', el('DIV', body, ['[role="menu"]']));
  const picker = el('BUTTON', el('DIV', body, ['[popover]:not(.board-tip)']));
  const mirrorItem = el('BUTTON', el('LI', el('DIV', root, ['.mirror'])));
  const elsewhere = el('BUTTON', body);
  for (const target of [editor, input, textarea, dialogButton, inBoardDialog, menuItem, picker, mirrorItem, elsewhere]) {
    for (const k of ['s', 'Escape', 'z']) assert.equal(boardKeySource(key(target, k), ctx), null, `${target.tagName} ${k}`);
  }
});
