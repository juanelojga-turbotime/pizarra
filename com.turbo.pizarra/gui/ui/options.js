// The options bar for the selection, and the menu that mirrors the right-click
// menu (whiteboard-frontend.md, section 15; mockup Board.dc.html). For stickies:
// the nine colour swatches and Show author; for shapes: the nine swatches and
// "No fill"; for arrows: Straight and Elbow (small icon buttons, ui/choice.js,
// spec #178 part C) (and, in "More", Edit label for one arrow); for sections:
// the nine swatches; for text boxes: "More" only, because the text size is in
// the formatting bar while you type (text/editor.js, 10 Dec 2026); for all: "More" with Bring to front, Send to back, Lock or Unlock,
// Create section and Delete, with Duplicate and Copy first (issue #45). A
// selection with a locked element shows "More" only, and when all of it is
// locked, "More" holds Unlock, Duplicate and Copy (step 6). A sticky's width switches only with its side handle
// (select.js). It shows only what applies to every selected element, and each
// choice sends one change for the whole selection. Over stickies it keeps clear
// of the quick-add pluses, so the top and bottom plus stay clickable, and over a
// section it sits above the section's name.
import { h, newId as domId, popupBag } from './dom.js';
import { icon } from '../icons.js';
import { SWATCHES, readTokens } from '../canvas/tokens.js';
import { cellInk } from '../canvas/draw/table.js';
import { toScreen } from '../canvas/camera.js';
import { boundsOf } from '../canvas/camera.js';
import { plusReach } from '../canvas/overlay.js';
import { isShape } from '../canvas/draw/frame.js';
import { isMac } from './help.js';
import { makeChoice } from './choice.js';
import { CELL_FILLS, CELL_INKS, styleTargets, sharedStyle } from '../tools/table.js';
import { TABLE_FONT } from '../limits.js';

// `els` are the selected elements: arrows add their own entries first. When
// all of them are locked, only Unlock is left. "Create section" shows when no
// section is selected: sections do not sit inside each other in the MVP.
// Duplicate and Copy carry their keys in the label, because the design system's
// menu has no place for a shortcut (issue #45). `mod` is "Ctrl" or "Cmd".
// A viewer (`edit` false) gets Copy alone: the other items change the board.
export function menuItems(t, els = [], mod = isMac() ? 'Cmd' : 'Ctrl', edit = true) {
  const copyItem = { label: t('menu.copy', { key: `${mod}+C` }), value: 'copy' };
  if (!edit) return [copyItem];
  const clip = [
    { label: t('menu.duplicate', { key: `${mod}+D` }), value: 'duplicate' },
    copyItem,
  ];
  if (els.length > 0 && els.every((e) => e.locked)) return [{ label: t('menu.unlock'), value: 'unlock' }, { type: 'divider' }, ...clip];
  const arrows = els.length > 0 && els.every((e) => e.type === 'arrow');
  const noSection = els.length > 0 && !els.some((e) => e.type === 'section');
  return [
    ...(arrows && els.length === 1 ? [{ label: t('menu.label'), value: 'label' }] : []),
    ...(arrows ? [{ label: t('style.straight'), value: 'straight' }, { label: t('style.elbow'), value: 'elbow' }, { type: 'divider' }] : []),
    ...clip,
    { type: 'divider' },
    { label: t('menu.front'), value: 'front' },
    { label: t('menu.back'), value: 'back' },
    { type: 'divider' },
    { label: t('menu.lock'), value: 'lock' },
    ...(noSection ? [{ label: t('menu.section'), value: 'section' }] : []),
    { type: 'divider' },
    { label: t('menu.delete'), value: 'delete', destructive: true },
  ];
}

// boxOf(el) answers the box an element is drawn in (an arrow's is its route's).
// The menu of a right-click on empty board: Paste, when Whiteboard's own
// clipboard holds something (a menu cannot read the system clipboard).
export function emptyMenuItems(t, { canPaste = false } = {}) {
  return canPaste ? [{ label: t('menu.paste'), value: 'paste' }] : [];
}

// The board box the bar keeps clear of: the elements' boxes and, for a section,
// its name above the frame, so the bar never covers the name (issue #41).
export function clearBox(els, boxOf = (e) => e, nameBox = null) {
  return boundsOf(els.flatMap((el) => {
    const name = el.type === 'section' && nameBox ? nameBox(el) : null;
    return name ? [boxOf(el), name] : [boxOf(el)];
  }));
}

// The table's style controls act on the selected row or column (`part`), else
// on the cell last edited (`cell`), else on the whole table (Juan's FigJam
// review, 10 Dec 2026): what they show and where they send.
export function tableScope(el, part = null, cell = null) {
  if (part) return { kind: part.kind, keys: styleTargets(el, part) };
  // `cell` is one key or the keys of the selected cells.
  const all = styleTargets(el);
  const keys = (Array.isArray(cell) ? cell : cell ? [cell] : []).filter((k) => all.includes(k));
  if (keys.length) return { kind: 'cell', keys };
  return { kind: 'table', keys: styleTargets(el) };
}

// The menu entries of a fill or text colour pick: the current one marked.
export function colorEntries(t, kind, current) {
  const values = kind === 'fill' ? ['none', ...CELL_FILLS] : ['auto', ...CELL_INKS];
  return values.map((v) => ({ label: `${v === current ? '✓ ' : ''}${t(`cell.${kind}.${v}`)}`, value: v }));
}

// Fill and Text colour pills for some cells, as the options bar and the cell
// editor's formatting bar both show them (one bar at a time, never both).
export function cellPicks({ t, popups, el, keys, onCellStyle, scope = { kind: 'cell', keys } }) {
  const pick = (kind, current, label) => {
    const b = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-button--sm board-options__pick',
      'aria-label': label },
    h('span', { className: `board-options__dot board-swatch--${current || 'none'} board-cell--${current || 'none'}` }), label);
    popups.tip(b, label);
    // A palette of round swatches, like the sticky colours (Juan, 11 Dec 2026):
    // the names live in the tooltip and aria-label, the current one is ringed.
    const values = kind === 'fill' ? ['none', ...CELL_FILLS] : ['auto', ...CELL_INKS];
    // The design system's Popover holds the swatch row (whiteboard-frontend.md, "Design system gaps").
    const panel = h('div', { className: 'pana-popover board-swatches board-cell-palette', role: 'group', 'aria-label': label,
      popover: 'auto', 'data-side': 'below' });
    const apply = (v) => { panel.hidePopover?.(); onCellStyle(kind === 'fill' ? { fill: v } : { color: v === 'auto' ? null : v }, scope); };
    // Text swatches show the ink the canvas really paints (cellInk), not the tint.
    const tokens = kind === 'color' ? readTokens() : null;
    for (const v of values) {
      const name = t(`cell.${kind}.${v}`);
      const ink = tokens && v !== 'auto' ? cellInk({ color: v }, tokens) : null;
      const sw = h('button', { type: 'button', className: `board-swatch board-swatch--${v} board-cell--${v}`, 'aria-label': name,
        'aria-pressed': String(v === current), onClick: () => apply(v) });
      if (ink) sw.style.setProperty('--_tint', ink);
      panel.append(sw);
      popups.tip(sw, name);
    }
    popups.panel(b, panel);
    return b;
  };
  return [pick('fill', sharedStyle(el, keys, 'fill', 'none'), t('cell.fillLabel')),
    pick('color', sharedStyle(el, keys, 'color', 'auto'), t('cell.colorLabel'))];
}

export function makeOptions({ t, view, onColor, onAuthor, onFill, onStyle, onSectionColor, onMenu, boxOf = (e) => e, nameBox = null,
  tablePart = () => null, tableCell = () => null, onTableSize = () => {}, onCellStyle = () => {} }) {
  const root = h('div', { className: 'board-options', role: 'toolbar', 'aria-label': t('options.label') });
  root.hidden = true;
  view.domLayer.append(root);
  let els = [];
  let key = '';
  const popups = popupBag();

  function swatchGroup(label, current, pick, extra = []) {
    return h('div', { className: 'board-swatches', role: 'group', 'aria-label': label },
      SWATCHES.map((c) => named(h('button', {
        type: 'button', className: `board-swatch board-swatch--${c}`, 'aria-label': t(`color.${c}`),
        'aria-pressed': String(c === current), onClick: () => pick(c),
      }), t(`color.${c}`))), extra);
  }

  // Each swatch shows its colour's name on hover and focus (issue #43).
  function named(button, name) {
    popups.tip(button, name);
    return button;
  }

  // Text size and arrow style: the shared choice control (ui/choice.js).
  function choice(kind, current, pick) {
    return makeChoice({ t, kind, current, pick, tip: (b, text) => popups.tip(b, text) }).el;
  }

  function render() {
    popups.clear();
    const same = (key) => (els.length && els.every((e) => e[key] === els[0][key]) ? els[0][key] : null);
    const parts = [];
    if (els.some((e) => e.locked)) {
      // Nothing to change on a locked element but unlocking it, in "More".
    } else if (els.every((e) => e.type === 'sticky')) {
      parts.push(swatchGroup(t('options.color'), same('color'), onColor));
      const id = domId('author');
      const sw = h('input', { type: 'checkbox', role: 'switch', className: 'pana-switch pana-switch--sm', id,
        checked: els.every((e) => e.show_author), onChange: (e) => onAuthor(e.target.checked) });
      parts.push(h('label', { className: 'pana-switch-field board-options__author', for: id }, sw,
        h('span', { className: 'pana-switch-field__labels' }, h('span', { className: 'pana-switch-field__label' }, t('options.author')))));
    } else if (els.every((e) => isShape(e))) {
      const fill = same('fill');
      const none = named(h('button', { type: 'button', className: 'board-swatch board-swatch--none', 'aria-label': t('options.noFill'),
        'aria-pressed': String(fill === 'none'), onClick: () => onFill('none') }), t('options.noFill'));
      parts.push(swatchGroup(t('options.fill'), fill, onFill, [none]));
    } else if (els.every((e) => e.type === 'arrow')) {
      parts.push(choice('style', same('style'), onStyle));
    } else if (els.every((e) => e.type === 'section')) {
      parts.push(swatchGroup(t('options.color'), same('color'), onSectionColor));
    } else if (els.length === 1 && els[0].type === 'table') {
      parts.push(...tableControls(els[0]));
    }
    const more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button pana-button--sm',
      'aria-label': t('options.more') }, icon('more-horizontal', 'pana-icon'));
    popups.tip(more, t('options.more'));
    popups.menu(more, menuItems(t, els), (value) => onMenu(value));
    parts.push(more);
    root.replaceChildren(...parts);
  }

  // Scope tag, text size pills, then Fill and Text colour as pill buttons that
  // open a menu of colours, each with a dot of the colour it holds now.
  function tableControls(el) {
    const scope = tableScope(el, tablePart(), tableCell());
    const tag = h('span', { className: 'pana-badge board-options__scope' }, t(`cell.scope.${scope.kind}`));
    const tableWide = scope.kind === 'table';
    const own = scope.keys.some((k) => el.cell_styles?.[k]?.size);
    const size = tableWide ? (own ? null : el.font_size || TABLE_FONT) : sharedStyle(el, scope.keys, 'size', el.font_size || TABLE_FONT);
    const sizes = choice('tsize', size === null ? null : String(size), (v) => onTableSize(Number(v), scope));
    return [tag, sizes, ...cellPicks({ t, popups, el, keys: scope.keys, onCellStyle, scope })];
  }

  function place() {
    if (root.hidden || !els.length) return;
    const b = clearBox(els, boxOf, nameBox);
    const cam = view.camera;
    const [x, y] = toScreen(cam, b.x + b.w / 2, b.y);
    const w = root.offsetWidth;
    const left = Math.max(8, Math.min(view.width - w - 8, x - w / 2));
    // Over stickies it keeps clear of the quick-add pluses; over a table, of
    // its column handles and their pluses.
    const gap = els.every((e) => e.type === 'sticky') ? Math.max(14, plusReach(cam.zoom) + 4)
      : els.length === 1 && els[0].type === 'table' ? 44 : 14;
    const top = y - root.offsetHeight - gap < 56 ? toScreen(cam, 0, b.y + b.h)[1] + gap : y - root.offsetHeight - gap;
    root.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  const off = view.onCamera(() => place());
  return {
    // Show the bar for these elements, or hide it with an empty list.
    show(next) {
      // Re-render only when what the bar shows changes, not on every move.
      const nextKey = JSON.stringify([next.map((e) => [e.id, e.type, e.color, e.wide, e.show_author, e.fill, e.size, e.style, e.locked,
        e.font_size, e.cell_styles, e.row_ids, e.col_ids]), next.length === 1 ? [tablePart(), tableCell()] : null]);
      els = next;
      root.hidden = !next.length;
      if (nextKey !== key && next.length) {
        key = nextKey;
        // Keep the keyboard where it was across the render.
        const focused = root.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') || document.activeElement.textContent : null;
        render();
        if (focused) [...root.querySelectorAll('button, input')].find((b) => (b.getAttribute('aria-label') || b.textContent) === focused)?.focus();
      }
      place();
    },
    destroy() { off(); popups.clear(); root.remove(); },
  };
}
