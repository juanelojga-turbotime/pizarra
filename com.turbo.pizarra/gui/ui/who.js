// Who is here (whiteboard-frontend.md, section 14): one Avatar per person on the
// board, their initial in their colour, "+N" after five, and their name in a
// Tooltip. A Pana working on the board shows as "<name>'s Pana", with its note.
import { h, popupBag } from './dom.js';
import { initial } from '../format.js';

const MAX_SHOWN = 5;

export function makeWho({ t }) {
  const root = h('div', { className: 'pana-avatar-group pana-avatar-group--sm board-who', role: 'group', 'aria-label': t('who.label') });
  let key = '';
  const popups = popupBag();

  return {
    el: root,
    destroy: () => popups.clear(),
    update(people) {
      const list = [...people].sort((a, b) => (a.name || '').localeCompare(b.name || '') || a.caller.localeCompare(b.caller));
      // Reserve space for the shared timer on narrow boards. Keep all names in +N.
      const limit = window.innerWidth <= 520 ? 1 : MAX_SHOWN;
      const next = limit + JSON.stringify(list.map((p) => [p.caller, p.name, p.pana_name, p.color, p.via, p.note]));
      if (next === key) return;
      key = next;
      popups.clear();
      root.hidden = list.length === 0;
      const shown = list.slice(0, limit).map((p) => {
        const name = p.name || t('who.someone');
        const label = p.via === 'pana' ? p.pana_name || t('who.pana', { name }) : name;
        const full = p.via === 'pana' && p.note ? `${label}: ${p.note}` : label;
        const a = h('span', { className: `pana-avatar board-who__avatar board-who__avatar--${p.color}`, role: 'img', 'aria-label': full, tabindex: '0' },
          h('span', { className: 'pana-avatar__initials' }, initial(name)));
        popups.tip(a, full);
        return a;
      });
      const rest = list.length - shown.length;
      if (rest > 0) {
        const more = h('span', { className: 'pana-avatar-group__more', role: 'img', 'aria-label': t('who.more', { n: rest }) }, `+${rest}`);
        popups.tip(more, list.slice(limit).map((p) => p.name || t('who.someone')).join(', '));
        shown.push(more);
      }
      root.replaceChildren(...shown);
    },
  };
}
