// The board list, Whiteboard's home screen (whiteboard-frontend.md, section 15;
// mockup Main.dc.html). One 624 px column, a Card per board under a heading per
// Group (issue #78), an EmptyState when there are none, a Skeleton while loading.
// "New board" for the admin and anyone in a Group; "People" for the admin and
// Group managers; "Trash" for them and for owners with a board in Trash. Each
// card's Dropdown has rename, duplicate and delete for the owner, the board's
// Group managers and the admin; duplicate also needs a Group for the copy,
// because it creates a board. Someone in no Group reads whom to ask, and can
// ask from here; the admin sees the request in People (issue #66).
import { h } from './dom.js';
import { banner, loadFailure } from './notices.js';
import { icon } from '../icons.js';
import { ago } from '../format.js';
import { MAX_NAME } from '../limits.js';
import { versionNote } from '../version.js';

export function renderListLoading(view, t) {
  view.replaceChildren(
    h('header', { className: 'list-header' }, h('h1', { className: 'list-title' }, t('list.title'))),
    h('div', { className: 'list-cards', 'aria-busy': 'true', 'aria-label': t('common.loading') },
      [0, 1, 2].map((i) => h('div', { className: 'pana-skeleton list-skeleton', 'aria-hidden': 'true',
        style: { '--pana-skeleton-index': String(i) } }))));
}

// The list could not load: say why, with a Retry when it can help, instead of an empty list.
export function renderListFailure(view, t, err, onRetry) {
  const { key, retry } = loadFailure(err, 'list.offline');
  view.replaceChildren(
    h('header', { className: 'list-header' }, h('h1', { className: 'list-title' }, t('list.title'))),
    h('div', { className: 'pana-empty-state' },
      h('div', { className: 'pana-empty-state__text' },
        h('p', { className: 'pana-empty-state__description' }, t(key))),
      retry ? h('div', { className: 'pana-empty-state__actions' },
        h('button', { type: 'button', className: 'pana-button pana-button--secondary', onClick: onRetry },
          t('common.retry'))) : null),
    versionFooter(t));
}

// The quiet footer: the GUI bundle's version, and the host's when it is known
// and differs (issue #67). Quiet as a note, a plain line when they differ.
export function versionFooter(t, backendVersion = null) {
  const v = versionNote(undefined, backendVersion);
  return h('p', { className: 'list-version' + (v.mismatch ? ' list-version--mismatch' : ''), role: v.mismatch ? 'status' : null },
    v.mismatch ? t('list.versionMismatch', { version: v.gui, host: v.backend }) : t('list.version', { version: v.gui }));
}

export const ROLE_BADGE = { admin: ' pana-badge--purple', owner: ' pana-badge--green', group_manager: ' pana-badge--green', editor: ' pana-badge--blue', viewer: '' };

// The caller's Groups from list_boards (every Group for the admin), by name.
export const groupsOf = (data) => data.groups || [];

// The Group a copy of `board` goes to: the board's own Group when the caller is
// in it (the admin is in every one), else their first Group by name. Null for a
// person in no Group, who cannot duplicate. No DOM: tests import it.
export function copyGroup(board, data) {
  const groups = groupsOf(data);
  if (board.group_id && (data.is_admin || groups.some((g) => g.id === board.group_id))) return board.group_id;
  return groups[0]?.id || null;
}

// The card menu's items for one board. No DOM: tests import it. A phone is
// view only (product 6.11, issue #44), so it gets none. `groups`: the caller's
// Groups; with none there is no Group to copy into, so no duplicate.
export function cardMenuItems(t, board, { isAdmin, groups = [], phone = false }) {
  if (phone || (board.role !== 'owner' && board.role !== 'group_manager' && board.role !== 'admin')) return [];
  const items = [{ label: t('board.rename'), value: 'rename' }];
  if (isAdmin || groups.length) items.push({ label: t('list.duplicate'), value: 'duplicate' });
  items.push({ type: 'divider' }, { label: t('list.delete'), value: 'delete', destructive: true });
  return items;
}

// The duplicate's name, "<name> (copy)", within MAX_NAME characters. The
// original name is cut, not the suffix, so the copy never looks like the
// original. Counted in code points, as the back end counts.
export function copyName(t, name) {
  const room = MAX_NAME - [...t('list.copyName', { name: '' })].length;
  const cut = [...name].slice(0, Math.max(0, room)).join('').trim();
  return t('list.copyName', { name: cut }).trim();
}

// Whether the caller manages at least one Group (the admin manages all).
export function managesAGroup(data) {
  return !!(data.is_admin || groupsOf(data).some((g) => g.manager));
}

// Trash shows for the admin, for Group managers (who see their Groups' Trash),
// and for anyone with a board of theirs in Trash.
export function showsTrash(data) {
  return !!(managesAGroup(data) || data.in_trash > 0);
}

// What the list's header offers. On a phone, which is view only (product 6.11,
// issue #44), nothing that changes boards or people: no New board, no Trash
// (it restores), no People. No DOM: tests import it.
export function listActions(data, { phone = false } = {}) {
  if (phone) return { create: false, trash: false, people: false };
  return { create: !!(data.is_admin || groupsOf(data).length), trash: showsTrash(data), people: managesAGroup(data) };
}

// The boards by Group (issue #78): one entry per Group, by name, each with its
// boards in the list's order. A board with no Group (none since 0.14.0, but an
// old row could have one) goes last, under no name. No DOM: tests import it.
export function groupBoards(boards) {
  const byId = new Map();
  for (const board of boards) {
    const id = board.group_id || '';
    if (!byId.has(id)) byId.set(id, { id, name: board.group_name || '', boards: [] });
    byId.get(id).boards.push(board);
  }
  return [...byId.values()].sort((a, b) => (!a.id - !b.id)
    || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id));
}

// For a guest who cannot make boards (not the admin, not a manager): whom to
// ask, by the admin's name from list_boards, or that they already asked
// (issue #66). Null for everyone else. No DOM: tests import it.
export function askAdminHint(t, data) {
  if (data.is_admin || data.is_manager) return null;
  const key = data.manager_requested ? 'list.asked' : 'list.askAdmin';
  return data.admin_name ? t(key, { name: data.admin_name }) : t(`${key}NoName`);
}

// Whether the hint offers "Ask to make boards": a guest who has not asked yet,
// on a computer (a phone offers no changes, product 6.11).
export function canAskAdmin(data, { phone = false } = {}) {
  return !phone && !data.is_admin && !data.is_manager && !data.manager_requested;
}

// The card menus of the last render: the design system adds their popups to
// <body>, so each render drops the ones before it.
let cardMenus = [];

export function renderList({ view, t, lang, data, phone = false, onOpen, onNew, onRename, onDuplicate, onDelete, onTrash, onPeople, onAskAdmin }) {
  for (const el of cardMenus) el.remove();
  cardMenus = [];
  const { boards, is_admin: isAdmin, admin_name: adminName } = data;
  const groups = groupsOf(data);
  const offer = listActions(data, { phone });
  const canCreate = offer.create;
  const manages = isAdmin || groups.length > 0; // makes boards, on a computer
  const ask = askAdminHint(t, data);
  const askButton = (extra) => (onAskAdmin && canAskAdmin(data, { phone })
    ? h('button', { type: 'button', className: `pana-button pana-button--secondary${extra}`, onClick: onAskAdmin },
      t('list.askButton')) : null);
  const requests = offer.people ? data.access_requests ?? data.manager_requests ?? 0 : 0;
  const trashButton = offer.trash && onTrash
    ? h('button', { type: 'button', className: 'pana-button pana-button--secondary', onClick: onTrash },
      icon('delete-02', 'pana-icon pana-icon--sm'), t('list.trash')) : null;
  const header = h('header', { className: 'list-header' },
    h('div', { className: 'list-heading' },
      h('h1', { className: 'list-title' }, t('list.title')),
      boards.length ? h('p', { className: 'list-count' }, t(boards.length === 1 ? 'list.countOne' : 'list.count', { n: boards.length })) : null),
    h('div', { className: 'list-actions' },
      trashButton,
      offer.people ? h('button', { type: 'button', className: 'pana-button pana-button--secondary', onClick: onPeople },
        icon('user-group', 'pana-icon pana-icon--sm'), t('list.people'),
        requests ? h('span', { className: 'pana-badge pana-badge--orange pana-badge--sm' },
          t('list.peopleRequests', { n: requests })) : null) : null,
      canCreate ? h('button', { type: 'button', className: 'pana-button pana-button--primary', onClick: onNew },
        icon('add-01', 'pana-icon pana-icon--sm'), t('list.new')) : null));

  if (!boards.length) {
    const asking = askButton('');
    view.replaceChildren(header, h('div', { className: 'pana-empty-state' },
      h('div', { className: 'pana-empty-state__icon', 'aria-hidden': 'true' }, icon('grid-view', 'pana-icon pana-icon--lg pana-icon--secondary')),
      h('div', { className: 'pana-empty-state__text' },
        h('h2', { className: 'pana-empty-state__title' }, t(manages ? 'list.emptyManagerTitle' : 'list.emptyGuestTitle')),
        h('p', { className: 'pana-empty-state__description' }, t(!manages ? 'list.emptyGuest' : phone ? 'list.emptyPhone' : 'list.emptyManager')),
        ask ? h('p', { className: 'pana-empty-state__description list-ask' }, ask) : null),
      canCreate ? h('div', { className: 'pana-empty-state__actions' },
        h('button', { type: 'button', className: 'pana-button pana-button--primary', onClick: onNew }, t('list.new')))
        : asking ? h('div', { className: 'pana-empty-state__actions' }, asking) : null),
      versionFooter(t, data.version));
    return;
  }

  const who = isAdmin ? t('list.hostedByYou') : adminName ? t('list.hostedBy', { name: adminName }) : t('list.hostedByAdmin');
  const sections = groupBoards(boards);
  const headed = sections.length > 1; // one Group among the boards: no heading
  const card = (board) => {
    const target = h('a', { className: 'pana-card__target', href: board.id ? `?board=${encodeURIComponent(board.id)}` : '#',
      'aria-label': board.name,
      onClick: (e) => { e.preventDefault(); onOpen(board); } });
    const roleBadge = h('span', { className: `pana-badge${ROLE_BADGE[board.role] || ''}` }, t(`role.${board.role}`));
    let more = null;
    const items = cardMenuItems(t, board, { isAdmin, groups, phone });
    if (items.length) {
      more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button list-more',
        'aria-label': t('list.moreFor', { name: board.name }) }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
      more.addEventListener('click', (e) => e.stopPropagation());
      const actions = { rename: onRename, duplicate: onDuplicate, delete: onDelete };
      const menu = window.PanaMenu?.attach(more, items, (value) => actions[value]?.(board), { align: 'end' });
      if (menu?.el) cardMenus.push(menu.el);
    }
    return h('div', { className: 'pana-card pana-card--clickable pana-card--low list-card' },
      target,
      h('div', { className: 'list-card__main' },
        h(headed ? 'h3' : 'h2', { className: 'pana-card__title list-card__title' }, board.name),
        h('p', { className: 'list-card__meta' }, `${who} · ${t('list.edited', { when: ago(board.updated_at, lang) })}`)),
      h('div', { className: 'list-card__end' }, roleBadge, more));
  };
  const cardList = headed
    ? h('div', { className: 'list-groups' }, sections.map((g) => {
      const titleId = `list-group-${g.id || 'none'}`;
      return h('section', { className: 'list-group', 'aria-labelledby': titleId },
        h('h2', { className: 'list-group__title', id: titleId }, g.name || t('list.noGroup'), ' ',
          h('span', { className: 'list-group__count' }, t(g.boards.length === 1 ? 'list.countOne' : 'list.count', { n: g.boards.length }))),
        h('div', { className: 'list-cards' }, g.boards.map(card)));
    }))
    : h('div', { className: 'list-cards' }, boards.map(card));
  const footer = versionFooter(t, data.version);
  if (!ask) {
    view.replaceChildren(header, cardList, footer);
    return;
  }
  const note = banner(ask, 'info');
  const button = askButton(' pana-button--sm');
  if (button) note.querySelector('.pana-banner').append(h('div', { className: 'pana-banner__end' }, button));
  view.replaceChildren(header, note, cardList, footer);
}
