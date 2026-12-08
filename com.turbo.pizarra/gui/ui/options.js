// The options bar for the selection, and the menu that mirrors the right-click
// menu (pizarra-frontend.md, section 15; mockup Board.dc.html). For stickies:
// the nine colour swatches and Show author; for shapes: the nine swatches and
// "No fill"; for text boxes: Small, Medium and Large; for all: "More" with Bring
// to front, Send to back and Delete. A sticky's width switches only with its side handle
// (select.js). It shows only what applies to every selected element, and each
// choice sends one change for the whole selection. Over stickies it keeps clear
// of the quick-add pluses, so the top and bottom plus stay clickable.
import { h, newId as domId, popupBag } from './dom.js';
import { icon } from '../icons.js';
import { SWATCHES } from '../canvas/tokens.js';
import { toScreen } from '../canvas/camera.js';
import { boundsOf } from '../canvas/camera.js';
import { plusReach } from '../canvas/overlay.js';
import { isShape } from '../canvas/draw/frame.js';

export function menuItems(t) {
  return [
    { label: t('menu.front'), value: 'front' },
    { label: t('menu.back'), value: 'back' },
    { type: 'divider' },
    { label: t('menu.delete'), value: 'delete', destructive: true },
  ];
}

export function makeOptions({ t, view, onColor, onAuthor, onFill, onSize, onMenu }) {
  const root = h('div', { className: 'board-options', role: 'toolbar', 'aria-label': t('options.label') });
  root.hidden = true;
  view.domLayer.append(root);
  let els = [];
  let key = '';
  const popups = popupBag();

  function swatchGroup(label, current, pick, extra = []) {
    return h('div', { className: 'board-swatches', role: 'group', 'aria-label': label },
      SWATCHES.map((c) => h('button', {
        type: 'button', className: `board-swatch board-swatch--${c}`, 'aria-label': t(`color.${c}`),
        'aria-pressed': String(c === current), onClick: () => pick(c),
      })), extra);
  }

  function render() {
    popups.clear();
    const same = (key) => (els.length && els.every((e) => e[key] === els[0][key]) ? els[0][key] : null);
    const parts = [];
    if (els.every((e) => e.type === 'sticky')) {
      parts.push(swatchGroup(t('options.color'), same('color'), onColor));
      const id = domId('author');
      const sw = h('input', { type: 'checkbox', role: 'switch', className: 'pana-switch pana-switch--sm', id,
        checked: els.every((e) => e.show_author), onChange: (e) => onAuthor(e.target.checked) });
      parts.push(h('label', { className: 'pana-switch-field board-options__author', for: id }, sw,
        h('span', { className: 'pana-switch-field__labels' }, h('span', { className: 'pana-switch-field__label' }, t('options.author')))));
    } else if (els.every((e) => isShape(e))) {
      const fill = same('fill');
      const none = h('button', { type: 'button', className: 'board-swatch board-swatch--none', 'aria-label': t('options.noFill'),
        'aria-pressed': String(fill === 'none'), onClick: () => onFill('none') });
      parts.push(swatchGroup(t('options.fill'), fill, onFill, [none]));
    } else if (els.every((e) => e.type === 'text')) {
      const size = same('size');
      const group = h('div', { className: 'pana-segmented pana-segmented--sm', role: 'radiogroup', 'aria-label': t('options.size') },
        ['small', 'medium', 'large'].map((v) => h('button', {
          type: 'button', role: 'radio', className: 'pana-segmented__item', 'data-value': v,
          'aria-checked': String(v === size), tabindex: v === (size || 'small') ? '0' : '-1',
        }, h('span', { className: 'pana-segmented__label' }, t(`size.${v}`)))));
      group.addEventListener('change', (e) => onSize(e.detail.value));
      parts.push(group);
      requestAnimationFrame(() => window.PanaSegmented?.bind(group));
    }
    const more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button',
      'aria-label': t('options.more') }, icon('more-horizontal', 'pana-icon'));
    popups.tip(more, t('options.more'));
    popups.menu(more, menuItems(t), (value) => onMenu(value));
    parts.push(more);
    root.replaceChildren(...parts);
  }

  function place() {
    if (root.hidden || !els.length) return;
    const b = boundsOf(els);
    const cam = view.camera;
    const [x, y] = toScreen(cam, b.x + b.w / 2, b.y);
    const w = root.offsetWidth;
    const left = Math.max(8, Math.min(view.width - w - 8, x - w / 2));
    const gap = els.every((e) => e.type === 'sticky') ? Math.max(14, plusReach(cam.zoom) + 4) : 14;
    const top = y - root.offsetHeight - gap < 56 ? toScreen(cam, 0, b.y + b.h)[1] + gap : y - root.offsetHeight - gap;
    root.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  const off = view.onCamera(() => place());
  return {
    // Show the bar for these elements, or hide it with an empty list.
    show(next) {
      // Re-render only when what the bar shows changes, not on every move.
      const nextKey = JSON.stringify(next.map((e) => [e.id, e.type, e.color, e.wide, e.show_author, e.fill, e.size]));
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
