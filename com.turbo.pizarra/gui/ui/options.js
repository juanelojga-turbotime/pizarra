// The options bar for the selection, and the menu that mirrors the right-click
// menu (pizarra-frontend.md, section 15; mockup Board.dc.html). For stickies:
// the nine colour swatches, Square or Wide, Show author, and "More" with Bring
// to front, Send to back and Delete. It shows only what applies to every
// selected element, and each choice sends one change for the whole selection.
import { h, newId as domId, popupBag } from './dom.js';
import { icon } from '../icons.js';
import { SWATCHES } from '../canvas/tokens.js';
import { toScreen } from '../canvas/camera.js';
import { boundsOf } from '../canvas/camera.js';

export function menuItems(t) {
  return [
    { label: t('menu.front'), value: 'front' },
    { label: t('menu.back'), value: 'back' },
    { type: 'divider' },
    { label: t('menu.delete'), value: 'delete', destructive: true },
  ];
}

export function makeOptions({ t, view, onColor, onWidth, onAuthor, onMenu }) {
  const root = h('div', { className: 'board-options', role: 'toolbar', 'aria-label': t('options.label') });
  root.hidden = true;
  view.domLayer.append(root);
  let els = [];
  let key = '';
  const popups = popupBag();

  function render() {
    popups.clear();
    const stickies = els.filter((e) => e.type === 'sticky');
    const all = (fn) => stickies.length > 0 && stickies.every(fn);
    const color = all((e) => e.color === stickies[0].color) ? stickies[0].color : null;
    const parts = [];
    if (stickies.length === els.length) {
      const swatches = h('div', { className: 'board-swatches', role: 'group', 'aria-label': t('options.color') },
        SWATCHES.map((c) => h('button', {
          type: 'button', className: `board-swatch board-swatch--${c}`, 'aria-label': t(`color.${c}`),
          'aria-pressed': String(c === color), onClick: () => onColor(c),
        })));
      parts.push(swatches);
      const wide = all((e) => e.wide) ? 'wide' : all((e) => !e.wide) ? 'square' : null;
      const seg = h('div', { className: 'pana-segmented pana-segmented--sm', role: 'radiogroup', 'aria-label': t('options.width') },
        ['square', 'wide'].map((v) => h('button', {
          type: 'button', role: 'radio', className: 'pana-segmented__item', 'data-value': v,
          'aria-checked': String(v === wide), tabindex: v === (wide || 'square') ? '0' : '-1',
        }, t(`options.${v}`))));
      seg.addEventListener('change', (e) => onWidth(e.detail.value === 'wide'));
      parts.push(seg);
      window.PanaSegmented?.bind(seg);
      const id = domId('author');
      const sw = h('input', { type: 'checkbox', role: 'switch', className: 'pana-switch pana-switch--sm', id,
        checked: all((e) => e.show_author), onChange: (e) => onAuthor(e.target.checked) });
      parts.push(h('label', { className: 'pana-switch-field board-options__author', for: id }, sw,
        h('span', { className: 'pana-switch-field__labels' }, h('span', { className: 'pana-switch-field__label' }, t('options.author')))));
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
    const top = y - root.offsetHeight - 14 < 56 ? toScreen(cam, 0, b.y + b.h)[1] + 14 : y - root.offsetHeight - 14;
    root.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  const off = view.onCamera(() => place());
  return {
    // Show the bar for these elements, or hide it with an empty list.
    show(next) {
      // Re-render only when what the bar shows changes, not on every move.
      const nextKey = JSON.stringify(next.map((e) => [e.id, e.type, e.color, e.wide, e.show_author]));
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
