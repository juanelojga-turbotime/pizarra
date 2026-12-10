// The board list, Whiteboard's home screen (whiteboard-frontend.md, section 15;
// mockup Main.dc.html). A grid of Board cards about 960 px wide (issue #174):
// as many cards per row as fit at about 260 px each, under a heading per Group
// (issue #78); an EmptyState when there are none, Skeletons in the card's
// shape while loading. "New board" for the admin and anyone in a Group; a
// "More" menu beside it holds "People" (the admin and Group managers) and
// "Trash" (them and owners with a board in Trash). Each card's Dropdown has
// rename, duplicate and delete for the owner, the board's Group managers and
// the admin; duplicate also needs a Group for the copy, because it creates a
// board. A person in no Group reads the access message (ui/access.js, issue
// #81) and can ask from here; the admin and the Group managers see the request
// in People. Each card, top to bottom: the Thumbnail, full width and 16:9 (a
// Skeleton while it loads, or a placeholder; issue #117, the pictures load
// after the list, in thumbs.js); the name on one line with the menu; "Edited
// …"; the board's other Members as a small AvatarGroup (issue #115) and the
// Role Badge.
import { h } from './dom.js';
import { loadFailure } from './notices.js';
import { accessBanner, accessEmpty, accessState } from './access.js';
import { icon } from '../icons.js';
import { ago } from '../format.js';
import { MAX_NAME } from '../limits.js';
import { versionNote } from '../version.js';
import { tileState } from '../thumbs.js';

export function renderListLoading(view, t) {
  view.replaceChildren(
    h('header', { className: 'list-header' }, h('h1', { className: 'list-title' }, t('list.title'))),
    h('div', { className: 'list-cards', 'aria-busy': 'true', 'aria-label': t('common.loading') },
      [0, 1, 2].map((i) => skeletonCard(i))));
}

// A loading card in the card's shape (issue #174): the picture and two lines.
function skeletonCard(i) {
  const bone = (cls) => h('div', { className: `pana-skeleton ${cls}`, style: { '--pana-skeleton-index': String(i) } });
  return h('div', { className: 'pana-card list-card list-card--loading', 'aria-hidden': 'true' },
    bone('list-card__thumb list-skeleton__thumb'),
    h('div', { className: 'list-card__body' }, bone('list-skeleton__line'), bone('list-skeleton__line list-skeleton__line--short')));
}

// The list could not load: say why, with a Retry when it can help, instead of an empty list.
export function renderListFailure(view, t, err, onRetry) {
  const { key, retry } = loadFailure(err, 'list.offline');
  view.replaceChildren(
    h('header', { className: 'list-header' }, h('h1', { className: 'list-title' }, t('list.title'))),
    h('div', { className: 'pana-empty-state list-narrow' },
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

// No badge for 'admin': an Admin is on every board, so it would say the same on every card.
export const ROLE_BADGE = { owner: ' pana-badge--green', group_manager: ' pana-badge--green', editor: ' pana-badge--blue', viewer: '' };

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
// "Refresh thumbnail" (issue #117): the same people as Rename.
export function cardMenuItems(t, board, { isAdmin, groups = [], phone = false }) {
  if (phone || (board.role !== 'owner' && board.role !== 'group_manager' && board.role !== 'admin')) return [];
  const items = [{ label: t('board.rename'), value: 'rename' }];
  if (isAdmin || groups.length) items.push({ label: t('list.duplicate'), value: 'duplicate' });
  items.push({ label: t('list.refreshThumb'), value: 'refreshThumb' });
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
// People: the admin and every Group manager, who answer access requests (issue #81).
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

// The card's Member row (issue #115): the board's other Members from
// list_boards (Owner first, then Editors, then Viewers), three avatars, then
// "+N". Each avatar is the person's initial in their people colour, as in
// "Who is here". One tooltip on the whole row (issue #172): "Shared with Ana,
// Dana and Ben", "and N more" past three names. Null when the board is shared
// with nobody else. No DOM: tests import it.
export const MEMBERS_SHOWN = 3;
export function memberRow(t, members = []) {
  if (!members?.length) return null;
  const named = members.map((m) => ({ name: m.name || t('who.someone'), color: m.color }));
  const avatars = named.slice(0, MEMBERS_SHOWN).map((m) => ({ ...m, initial: ([...m.name.trim()][0] || '?').toUpperCase() }));
  const rest = named.length - avatars.length;
  return { avatars, more: rest ? { text: `+${rest}` } : null,
    tip: t('list.sharedWithNames', { names: namesList(t, named.map((m) => m.name)) }) };
}

// "Ana", "Ana and Ben", "Ana, Dana and Ben", "Ana, Dana, Ben and 4 more".
export function namesList(t, names) {
  const first = names.slice(0, MEMBERS_SHOWN);
  const rest = names.length - first.length;
  if (rest > 0) return t('list.namesMore', { names: first.join(', '), n: rest });
  if (first.length === 1) return first[0];
  return t('list.namesLast', { names: first.slice(0, -1).join(', '), last: first[first.length - 1] });
}

// The placeholder's words (issue #174): "Empty board" when the board has no
// Elements, else none (the board icon alone, for a board with Elements but no
// Thumbnail yet). No DOM: tests import it.
export function placeholderText(t, board) {
  return board.element_count === 0 ? t('list.emptyBoard') : null;
}

// The card's Thumbnail (issue #117), full width and 16:9 at the top of the card
// (issue #174): the picture, a Skeleton while it loads, or the placeholder.
// Hidden from screen readers: the card link names the board.
export function thumbTile(board, cache, t) {
  const tile = h('div', { className: 'list-card__thumb', 'aria-hidden': 'true', 'data-board': board.id });
  const empty = t ? placeholderText(t, board) : null;
  if (empty) tile.dataset.emptyText = empty;
  const state = tileState(board, cache);
  showTileState(tile, state, state === 'image' ? cache.get(board) : null);
  return tile;
}

// Paints a tile in a state of tileState (thumbs.js): a Skeleton while the
// picture loads or the list redraws it ('loading', 'healing', issue #175),
// the picture ('image', with its url), else the placeholder.
export function showTileState(tile, state, url = null) {
  if (state === 'loading' || state === 'healing') {
    tile.replaceChildren(h('div', { className: 'pana-skeleton list-card__thumb-skeleton' }));
  } else {
    showTile(tile, state === 'image' ? url : null);
  }
}

// Puts the picture in a tile, or the placeholder when url is null: the board
// icon on a light surface, with "Empty board" under it for a board with no
// Elements.
export function showTile(tile, url) {
  if (url) {
    tile.replaceChildren(h('img', { className: 'list-card__thumb-img', src: url, alt: '', draggable: 'false' }));
  } else {
    tile.replaceChildren(h('div', { className: 'list-card__placeholder' },
      icon('grid-view', 'pana-icon pana-icon--secondary list-card__placeholder-icon'),
      tile.dataset.emptyText ? h('span', { className: 'list-card__placeholder-text' }, tile.dataset.emptyText) : null));
  }
}

// The tile of board `id` in the list on screen, or null.
export function tileOf(view, id) {
  for (const el of view.querySelectorAll('.list-card__thumb')) if (el.dataset.board === id) return el;
  return null;
}

// The card link's label: the board's name, then "shared with" the first three
// names, "and N more" past them, so a screen reader hears what the row shows.
export function cardLabel(t, board) {
  const names = (board.members || []).map((m) => m.name || t('who.someone'));
  if (!names.length) return board.name;
  return t('list.sharedWith', { name: board.name, names: namesList(t, names) });
}

// The card menus of the last render: the design system adds their popups to
// <body>, so each render drops the ones before it.
let cardMenus = [];

export function renderList({ view, t, lang, data, phone = false, thumbs, onOpen, onNew, onRename, onDuplicate, onDelete,
  onRefreshThumb, onTrash, onPeople, onAsk }) {
  for (const el of cardMenus) el.remove();
  cardMenus = [];
  const { boards, is_admin: isAdmin } = data;
  const groups = groupsOf(data);
  const offer = listActions(data, { phone });
  const canCreate = offer.create;
  const manages = isAdmin || groups.length > 0; // makes boards, on a computer
  const access = accessState(data, { phone }); // a person in no Group (issue #81)
  const requests = offer.people ? data.access_requests || 0 : 0;
  // One primary action (New board); People and Trash live in a "More" menu
  // beside it (retro, Mau). Open access requests show in People's label and
  // as a dot on the button.
  const secondary = [];
  if (offer.people && onPeople) {
    const asking = requests ? ` · ${t(requests === 1 ? 'list.peopleRequestsOne' : 'list.peopleRequests', { n: requests })}` : '';
    secondary.push({ label: t('list.people') + asking, value: 'people' });
  }
  if (offer.trash && onTrash) secondary.push({ label: t('list.trash'), value: 'trash' });
  let moreButton = null;
  if (secondary.length) {
    moreButton = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-icon-button list-more',
      'aria-label': t('list.settings') }, icon('more-horizontal', 'pana-icon pana-icon--sm'),
    requests ? h('span', { className: 'list-more__dot', 'aria-hidden': 'true' }) : null);
    const tip = window.PanaTooltip?.attach(moreButton, t('list.settings'));
    if (tip?.el) cardMenus.push(tip.el);
    const m = window.PanaMenu?.attach(moreButton, secondary, (v) => (v === 'people' ? onPeople : onTrash)?.(), { align: 'end' });
    if (m?.el) cardMenus.push(m.el);
  }
  const header = h('header', { className: 'list-header' },
    h('div', { className: 'list-heading' },
      h('h1', { className: 'list-title' }, t('list.title')),
      boards.length ? h('p', { className: 'list-count' }, t(boards.length === 1 ? 'list.countOne' : 'list.count', { n: boards.length })) : null),
    h('div', { className: 'list-actions' },
      moreButton,
      canCreate ? h('button', { type: 'button', className: 'pana-button pana-button--primary', onClick: onNew },
        icon('add-01', 'pana-icon pana-icon--sm'), t('list.new')) : null));

  if (!boards.length && access) {
    view.replaceChildren(header, accessEmpty({ t, data, phone, onAsk }), versionFooter(t, data.version));
    return;
  }
  if (!boards.length) {
    view.replaceChildren(header, h('div', { className: 'pana-empty-state list-narrow' },
      h('div', { className: 'pana-empty-state__icon', 'aria-hidden': 'true' }, icon('grid-view', 'pana-icon pana-icon--lg pana-icon--secondary')),
      h('div', { className: 'pana-empty-state__text' },
        h('h2', { className: 'pana-empty-state__title' }, t(manages ? 'list.emptyManagerTitle' : 'list.emptyGuestTitle')),
        h('p', { className: 'pana-empty-state__description' }, t(!manages ? 'list.emptyGuest' : phone ? 'list.emptyPhone' : 'list.emptyManager'))),
      canCreate ? h('div', { className: 'pana-empty-state__actions' },
        h('button', { type: 'button', className: 'pana-button pana-button--primary', onClick: onNew }, t('list.new'))) : null),
      versionFooter(t, data.version));
    return;
  }

  const sections = groupBoards(boards);
  const headed = sections.length > 1; // one Group among the boards: no heading
  const card = (board) => {
    const target = h('a', { className: 'pana-card__target', href: board.id ? `?board=${encodeURIComponent(board.id)}` : '#',
      'aria-label': cardLabel(t, board),
      onClick: (e) => { e.preventDefault(); onOpen(board); } });
    const roleBadge = board.role === 'admin' ? null
      : h('span', { className: `pana-badge${ROLE_BADGE[board.role] || ''}` }, t(`role.${board.role}`));
    let more = null;
    const items = cardMenuItems(t, board, { isAdmin, groups, phone });
    if (items.length) {
      more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button list-more',
        'aria-label': t('list.moreFor', { name: board.name }) }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
      more.addEventListener('click', (e) => e.stopPropagation());
      const actions = { rename: onRename, duplicate: onDuplicate, delete: onDelete, refreshThumb: onRefreshThumb };
      const menu = window.PanaMenu?.attach(more, items, (value) => actions[value]?.(board), { align: 'end' });
      if (menu?.el) cardMenus.push(menu.el);
    }
    const members = avatarRow(board);
    return h('div', { className: 'pana-card pana-card--clickable list-card' },
      target,
      thumbs ? thumbTile(board, thumbs, t) : null,
      h('div', { className: 'list-card__body' },
        h('div', { className: 'list-card__top' },
          // Above the card link, so its hover title shows the full name; a click opens the board.
          h(headed ? 'h3' : 'h2', { className: 'pana-card__title list-card__title', title: board.name,
            onClick: () => onOpen(board) }, board.name),
          more),
        h('p', { className: 'list-card__meta' }, t('list.edited', { when: ago(board.updated_at, lang) })),
        members || roleBadge ? h('div', { className: 'list-card__foot' }, members, roleBadge) : null));
  };
  // The Member row: not focusable and hidden from screen readers (the card
  // link's label says the same); a click opens the board, like the card.
  const avatarRow = (board) => {
    const row = memberRow(t, board.members);
    if (!row) return null;
    const items = row.avatars.map((m) => h('span', { className: `pana-avatar board-who__avatar board-who__avatar--${m.color}` },
      h('span', { className: 'pana-avatar__initials' }, m.initial)));
    if (row.more) items.push(h('span', { className: 'pana-avatar-group__more' }, row.more.text));
    let api = null;
    const group = h('div', { className: 'pana-avatar-group pana-avatar-group--sm list-card__members', 'aria-hidden': 'true',
      onClick: () => { api?.hide?.(); onOpen(board); } }, items);
    api = window.PanaTooltip?.attach(group, row.tip);
    if (api?.el) cardMenus.push(api.el);
    group.removeAttribute('tabindex');
    group.removeAttribute('data-pana-tooltip-focus');
    return group;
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
  if (!access) {
    view.replaceChildren(header, cardList, footer);
    return;
  }
  const note = accessBanner({ t, data, phone, onAsk });
  note.classList.add('list-narrow');
  view.replaceChildren(header, note, cardList, footer);
}
