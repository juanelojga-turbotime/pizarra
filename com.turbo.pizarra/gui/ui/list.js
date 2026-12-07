// The board list, Pizarra's home screen (pizarra-frontend.md, section 15;
// mockup Main.dc.html). One 624 px column, a Card per board, an EmptyState when
// there are none, a Skeleton while loading. "New board" for the host only.
// Duplicate, delete and Trash come in step 9.
import { h } from './dom.js';
import { icon } from '../icons.js';
import { ago } from '../format.js';

export function renderListLoading(view, t) {
  view.replaceChildren(
    h('header', { className: 'list-header' }, h('h1', { className: 'list-title' }, t('list.title'))),
    h('div', { className: 'list-cards', 'aria-busy': 'true', 'aria-label': t('common.loading') },
      [0, 1, 2].map((i) => h('div', { className: 'pana-skeleton list-skeleton', 'aria-hidden': 'true',
        style: { '--pana-skeleton-index': String(i) } }))));
}

// The list could not load: say why, with a Retry, instead of an empty list.
export function renderListFailure(view, t, err, onRetry) {
  view.replaceChildren(
    h('header', { className: 'list-header' }, h('h1', { className: 'list-title' }, t('list.title'))),
    h('div', { className: 'pana-empty-state' },
      h('div', { className: 'pana-empty-state__text' },
        h('p', { className: 'pana-empty-state__description' },
          t(err && err.code === 'offline' ? 'error.offline' : 'error.internal'))),
      h('div', { className: 'pana-empty-state__actions' },
        h('button', { type: 'button', className: 'pana-button pana-button--secondary', onClick: onRetry },
          t('common.retry')))));
}

export function renderList({ view, t, lang, data, onOpen, onNew, onRename }) {
  const { boards, is_host: isHost, host_name: hostName } = data;
  const header = h('header', { className: 'list-header' },
    h('div', { className: 'list-heading' },
      h('h1', { className: 'list-title' }, t('list.title')),
      boards.length ? h('p', { className: 'list-count' }, t(boards.length === 1 ? 'list.countOne' : 'list.count', { n: boards.length })) : null),
    isHost ? h('button', { type: 'button', className: 'pana-button pana-button--primary', onClick: onNew },
      icon('add-01', 'pana-icon pana-icon--sm'), t('list.new')) : null);

  if (!boards.length) {
    view.replaceChildren(header, h('div', { className: 'pana-empty-state' },
      h('div', { className: 'pana-empty-state__icon', 'aria-hidden': 'true' }, icon('grid-view', 'pana-icon pana-icon--lg pana-icon--secondary')),
      h('div', { className: 'pana-empty-state__text' },
        h('h2', { className: 'pana-empty-state__title' }, t(isHost ? 'list.emptyHostTitle' : 'list.emptyGuestTitle')),
        h('p', { className: 'pana-empty-state__description' }, t(isHost ? 'list.emptyHost' : 'list.emptyGuest'))),
      isHost ? h('div', { className: 'pana-empty-state__actions' },
        h('button', { type: 'button', className: 'pana-button pana-button--primary', onClick: onNew }, t('list.new'))) : null));
    return;
  }

  const who = isHost ? t('list.hostedByYou') : hostName ? t('list.hostedBy', { name: hostName }) : t('list.hostedByHost');
  const cards = boards.map((board) => {
    const target = h('a', { className: 'pana-card__target', href: board.id ? `?board=${encodeURIComponent(board.id)}` : '#',
      'aria-label': board.name,
      onClick: (e) => { e.preventDefault(); onOpen(board); } });
    const roleBadge = isHost
      ? h('span', { className: 'pana-badge' }, t('role.host'))
      : h('span', { className: `pana-badge${board.role === 'editor' ? ' pana-badge--blue' : ''}` }, t(`role.${board.role}`));
    let more = null;
    if (board.role === 'editor') {
      more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button list-more',
        'aria-label': t('list.moreFor', { name: board.name }) }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
      more.addEventListener('click', (e) => e.stopPropagation());
      window.PanaMenu?.attach(more, [{ label: t('board.rename'), value: 'rename' }], (value) => {
        if (value === 'rename') onRename(board);
      }, { align: 'end' });
    }
    return h('div', { className: 'pana-card pana-card--clickable pana-card--low list-card' },
      target,
      h('div', { className: 'list-card__main' },
        h('h2', { className: 'pana-card__title list-card__title' }, board.name),
        h('p', { className: 'list-card__meta' }, `${who} · ${t('list.edited', { when: ago(board.updated_at, lang) })}`)),
      h('div', { className: 'list-card__end' }, roleBadge, more));
  });
  view.replaceChildren(header, h('div', { className: 'list-cards' }, cards));
}
