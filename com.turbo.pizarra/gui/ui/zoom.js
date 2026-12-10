// The zoom control: minus, percentage, plus, fit (whiteboard-product.md, section 5:
// a ButtonGroup), then "?" for the shortcuts panel (step 12), and "Back to
// content" (section 6.1). On a phone (`phone`): the percentage and fit only.
// Like every control on the board, the small size (spec #178, part C).
import { h } from './dom.js';
import { icon } from '../icons.js';
import { percent } from '../format.js';

export function makeZoom({ t, lang, onOut, onIn, onReset, onFit, onHelp = null, phone = false }) {
  const iconButton = (name, label, onClick, key) => {
    const b = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-icon-button pana-button--sm',
      'aria-label': label, 'aria-keyshortcuts': key || null, onClick }, icon(name, 'pana-icon pana-icon--sm'));
    window.PanaTooltip?.attach(b, key ? t('tool.withKey', { name: label, key }) : label);
    return b;
  };
  const value = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm board-zoom__value',
    'aria-label': t('zoom.reset'), onClick: onReset }, '100%');
  window.PanaTooltip?.attach(value, t('zoom.reset'));
  const help = onHelp ? h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-icon-button pana-button--sm board-zoom__help',
    'aria-label': t('help.title'), 'aria-keyshortcuts': '?', onClick: onHelp }, '?') : null;
  if (help) window.PanaTooltip?.attach(help, t('tool.withKey', { name: t('help.title'), key: '?' }));
  const fitButton = iconButton('center-focus', t('zoom.fit'), onFit, phone ? null : 'Shift+1');
  const el = h('div', { className: 'pana-button-group pana-button-group--elevated board-zoom', role: 'group',
    'aria-label': t('zoom.label') },
  phone ? null : iconButton('minus-sign', t('zoom.out'), onOut),
  value,
  phone ? null : iconButton('add-01', t('zoom.in'), onIn),
  fitButton,
  help);
  return {
    el,
    update(zoom) { value.textContent = percent(zoom, lang); },
  };
}

export function makeBackToContent({ t, onClick }) {
  const el = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm board-back', hidden: true, onClick },
    t('board.backToContent'));
  return {
    el,
    show(on) { el.hidden = !on; },
  };
}
