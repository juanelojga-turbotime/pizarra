// The zoom control: minus, percentage, plus, fit (pizarra-product.md, section 5:
// a ButtonGroup), and "Back to content" (section 6.1).
import { h } from './dom.js';
import { icon } from '../icons.js';
import { percent } from '../format.js';

export function makeZoom({ t, lang, onOut, onIn, onReset, onFit }) {
  const iconButton = (name, label, onClick, key) => {
    const b = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-icon-button',
      'aria-label': label, 'aria-keyshortcuts': key || null, onClick }, icon(name, 'pana-icon pana-icon--sm'));
    window.PanaTooltip?.attach(b, key ? t('tool.withKey', { name: label, key }) : label);
    return b;
  };
  const value = h('button', { type: 'button', className: 'pana-button pana-button--secondary board-zoom__value',
    'aria-label': t('zoom.reset'), onClick: onReset }, '100%');
  window.PanaTooltip?.attach(value, t('zoom.reset'));
  const el = h('div', { className: 'pana-button-group pana-button-group--elevated board-zoom', role: 'group',
    'aria-label': t('zoom.label') },
  iconButton('minus-sign', t('zoom.out'), onOut),
  value,
  iconButton('add-01', t('zoom.in'), onIn),
  iconButton('center-focus', t('zoom.fit'), onFit, 'Shift+1'));
  return {
    el,
    update(zoom) { value.textContent = percent(zoom, lang); },
  };
}

export function makeBackToContent({ t, onClick }) {
  const el = h('button', { type: 'button', className: 'pana-button pana-button--secondary board-back', hidden: true, onClick },
    t('board.backToContent'));
  return {
    el,
    show(on) { el.hidden = !on; },
  };
}
