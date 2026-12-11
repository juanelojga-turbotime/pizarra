// The board list, Whiteboard's home screen (whiteboard-frontend.md, section 15;
// mockup Main.dc.html). One grid of Board cards about 960 px wide (issue #174),
// latest edited first, as many cards per row as fit at about 260 px each, with a
// filter above it (step 17): "All", "Mine", "Shared with me" and each Group,
// from each board's `via` and `group_id`. An EmptyState when there are none,
// Skeletons in the card's shape while loading. "New board" for everyone: every
// Collaborator creates boards. A "More" menu beside it holds "Trash" (everyone)
// and "People" (the Host only). Each card's Dropdown has rename, duplicate,
// "Refresh thumbnail" and delete for the Owner, the Host and Admins; a copy has
// "No group". Each card, top to bottom: the Thumbnail, full width and 16:9 (a
// Skeleton while it loads, or a placeholder; issue #117, the pictures load
// after the list, in thumbs.js); the name on one line with the menu; "Edited
// …"; the board's other Members as a small AvatarGroup (issue #115) and the
// Role Badge: the caller's Role, or for the Host and Admins "Owner" on the
// boards they own and no Badge on the others.
import { h } from './dom.js';
import { loadFailure } from './notices.js';
import { icon } from '../icons.js';
import { ago, initial } from '../format.js';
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

// The colour of each Role Badge.
export const ROLE_BADGE = { owner: ' pana-badge--green', editor: ' pana-badge--blue', viewer: '' };

// Roles that may rename, duplicate and delete a board.
export const MANAGES = new Set(['owner', 'host', 'admin']);

// The Role Badge of a card: {role, cls}, or null for none. The Host and Admins
// reach every board, so a Badge saying so would be on every card: they get
// "Owner" on the boards they own (`via` 'owner') and no Badge on the others.
// No DOM: tests import it.
export function roleBadge(board) {
  if (board.role === 'host' || board.role === 'admin') {
    return board.via === 'owner' ? { role: 'owner', cls: ROLE_BADGE.owner } : null;
  }
  if (!(board.role in ROLE_BADGE)) return null;
  return { role: board.role, cls: ROLE_BADGE[board.role] };
}

// The filter's entries: All, Mine, Shared with me, then each Group by name
// from list_boards' `groups`. A Group's value is "group:<id>". No DOM: tests import it.
export function filterOptions(t, data) {
  return [
    { value: 'all', label: t('list.all') },
    { value: 'mine', label: t('list.mine') },
    { value: 'shared', label: t('list.shared') },
    ...(data.groups || []).map((g) => ({ value: `group:${g.id}`, label: g.name })),
  ];
}

// The filter's Dropdown: All, Mine, Shared with me as one radio group, then a
// divider and the Groups as a second one (issue #184, item 14). The picked
// entry is checked. No DOM: tests import it.
export function filterMenuItems(t, data, value) {
  const radio = (o) => ({ label: o.label, value: o.value, checked: o.value === value });
  const options = filterOptions(t, data);
  const fixed = options.slice(0, 3).map(radio);
  const groups = options.slice(3).map(radio);
  return [{ type: 'radio-group', label: t('list.filter'), items: fixed },
    ...(groups.length ? [{ type: 'divider' }, { type: 'radio-group', label: t('people.groups'), items: groups }] : [])];
}

// The count under "Boards": the boards the filter shows, "{n} of {total}
// boards" when it hides some (issue #184, bug 6). No DOM: tests import it.
export function boardCount(t, shown, total) {
  if (shown === total) return t(total === 1 ? 'list.countOne' : 'list.count', { n: total });
  return t(total === 1 ? 'list.countOfOne' : 'list.countOf', { n: shown, total });
}

// The boards a filter keeps, in the list's order. "Mine": the boards the caller
// owns; "Shared with me": the boards they reach through a row of their own or
// the board's Group; a Group: the boards whose Group it is. A board the Host or
// an Admin reaches only through their mark (`via` 'all') shows only under "All"
// and its Group. An unknown filter (a Group deleted since) keeps every board.
// No DOM: tests import it.
export function filterBoards(boards, filter = 'all') {
  const list = boards || [];
  if (filter === 'mine') return list.filter((b) => b.via === 'owner');
  if (filter === 'shared') return list.filter((b) => b.via === 'row' || b.via === 'group');
  if (typeof filter === 'string' && filter.startsWith('group:')) {
    const id = filter.slice(6);
    return list.filter((b) => b.group_id === id);
  }
  return list;
}

// The filter picked, for this tab only: "All" each time the page loads, kept
// while the person moves between the list and boards. A Group that is gone
// falls back to "All".
let currentFilter = 'all';
export function pickedFilter(data, picked = currentFilter) {
  return filterOptions((k) => k, data).some((o) => o.value === picked) ? picked : 'all';
}
export function setFilter(value) {
  currentFilter = value || 'all';
}

// The card menu's items for one board. No DOM: tests import it. A phone is
// view only (product 6.11, issue #44), so it gets none. The Owner, the Host and
// Admins get every item; a copy has "No group", so anyone of them may duplicate.
// "Refresh thumbnail" (issue #117): the same people as Rename.
export function cardMenuItems(t, board, { phone = false } = {}) {
  if (phone || !MANAGES.has(board.role)) return [];
  return [
    { label: t('board.rename'), value: 'rename' },
    { label: t('list.duplicate'), value: 'duplicate' },
    // Change who has access without opening the board (issue #185).
    { label: t('members.title'), value: 'access' },
    { label: t('list.refreshThumb'), value: 'refreshThumb' },
    { type: 'divider' },
    { label: t('list.delete'), value: 'delete', destructive: true },
  ];
}

// The duplicate's name, "<name> (copy)", within MAX_NAME characters. The
// original name is cut, not the suffix, so the copy never looks like the
// original. Counted in code points, as the back end counts.
export function copyName(t, name) {
  const room = MAX_NAME - [...t('list.copyName', { name: '' })].length;
  const cut = [...name].slice(0, Math.max(0, room)).join('').trim();
  return t('list.copyName', { name: cut }).trim();
}

// What the list's header offers. On a phone, which is view only (product 6.11,
// issue #44), nothing that changes boards or people: no New board, no Trash
// (it restores), no People. Everyone else creates boards and has Trash; People
// is the Host's only (step 17). No DOM: tests import it.
export function listActions(data, { phone = false } = {}) {
  if (phone) return { create: false, trash: false, people: false };
  return { create: true, trash: true, people: !!data.is_host };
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
  const avatars = named.slice(0, MEMBERS_SHOWN).map((m) => ({ ...m, initial: initial(m.name) }));
  const rest = named.length - avatars.length;
  return { avatars, more: rest ? { text: `+${rest}` } : null,
    tip: t('list.sharedWithNames', { names: namesList(t, named.map((m) => m.name)) }) };
}

// "Ana", "Ana and Ben", "Ana, Dana and Ben", "Ana, Dana, Ben and 4 more".
// A Group's tooltip: a compact hint, "Juan +5", never a long list of names.
export function compactNames(t, names) {
  if (names.length < 2) return names[0] || '';
  return t('who.compact', { name: names[0], n: names.length - 1 });
}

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

// The filter Dropdown above the grid (step 17; a Dropdown since issue #184,
// item 14: it opens under its button, never over the "Boards" title, and a
// divider sets the Groups apart). Its menu opens in <body>; the render drops
// it with the card menus. A plain select when the design system is missing.
function filterControl(t, data, value, onChange) {
  const id = 'list-filter';
  const label = h('label', { className: 'pana-selector-label', for: id }, t('list.filter'));
  const labelOf = (v) => filterOptions(t, data).find((o) => o.value === v)?.label || '';
  if (!window.PanaMenu?.attach) {
    const select = h('select', { id }, filterOptions(t, data).map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)));
    select.addEventListener('change', () => onChange(select.value));
    return h('div', { className: 'list-filter' }, label, select);
  }
  const text = h('span', {}, labelOf(value));
  const button = h('button', { id, className: 'pana-button pana-button--secondary pana-button--sm list-filter__button',
    type: 'button' }, text, icon('arrow-down-01', 'pana-icon pana-icon--sm'));
  let current = value;
  const menu = window.PanaMenu.attach(button, filterMenuItems(t, data, current), (picked) => {
    if (!picked || picked === current) return;
    current = picked;
    text.textContent = labelOf(picked);
    menu?.setItems?.(filterMenuItems(t, data, current));
    menu?.close?.();
    onChange(picked);
  });
  if (menu?.el) {
    cardMenus.push(menu.el);
    // The menu's radio rows send nothing for the entry already picked: that
    // pick closes the menu all the same.
    const onChecked = (e) => Boolean(e.target.closest?.('[role="menuitemradio"][aria-checked="true"]'));
    menu.el.addEventListener('click', (e) => { if (onChecked(e)) menu.close?.(); });
    menu.el.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && onChecked(e)) { e.preventDefault(); menu.close?.(); }
    });
  }
  return h('div', { className: 'list-filter' }, label, button);
}

export function renderList({ view, t, lang, data, phone = false, thumbs, onOpen, onNew, onRename, onDuplicate, onDelete,
  onRefreshThumb, onAccess, onTrash, onPeople }) {
  for (const el of cardMenus) el.remove();
  cardMenus = [];
  const { boards } = data;
  const offer = listActions(data, { phone });
  const canCreate = offer.create;
  // One primary action (New board); People and Trash live in a "More" menu
  // beside it (retro, Mau). No dot or count on it.
  const secondary = [];
  if (offer.people && onPeople) secondary.push({ label: t('list.people'), value: 'people' });
  if (offer.trash && onTrash) secondary.push({ label: t('list.trash'), value: 'trash' });
  let moreButton = null;
  if (secondary.length) {
    moreButton = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-icon-button list-more',
      'aria-label': t('list.settings') }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
    const tip = window.PanaTooltip?.attach(moreButton, t('list.settings'));
    if (tip?.el) cardMenus.push(tip.el);
    const m = window.PanaMenu?.attach(moreButton, secondary, (v) => (v === 'people' ? onPeople : onTrash)?.(), { align: 'end' });
    if (m?.el) cardMenus.push(m.el);
  }
  const header = h('header', { className: 'list-header' },
    h('div', { className: 'list-heading' },
      h('h1', { className: 'list-title' }, t('list.title')),
      boards.length ? h('p', { className: 'list-count' }, boardCount(t, boards.length, boards.length)) : null),
    h('div', { className: 'list-actions' },
      moreButton,
      canCreate ? h('button', { type: 'button', className: 'pana-button pana-button--primary', onClick: onNew },
        icon('add-01', 'pana-icon pana-icon--sm'), t('list.new')) : null));

  if (!boards.length) {
    view.replaceChildren(header, h('div', { className: 'pana-empty-state list-narrow' },
      h('div', { className: 'pana-empty-state__icon', 'aria-hidden': 'true' }, icon('grid-view', 'pana-icon pana-icon--lg pana-icon--secondary')),
      h('div', { className: 'pana-empty-state__text' },
        h('h2', { className: 'pana-empty-state__title' }, t('list.emptyManagerTitle')),
        h('p', { className: 'pana-empty-state__description' }, t(phone ? 'list.emptyPhone' : 'list.emptyManager'))),
      canCreate ? h('div', { className: 'pana-empty-state__actions' },
        h('button', { type: 'button', className: 'pana-button pana-button--primary', onClick: onNew }, t('list.new'))) : null),
      versionFooter(t, data.version));
    return;
  }

  const card = (board) => {
    const target = h('a', { className: 'pana-card__target', href: board.id ? `?board=${encodeURIComponent(board.id)}` : '#',
      'aria-label': cardLabel(t, board),
      onClick: (e) => { e.preventDefault(); onOpen(board); } });
    const badge = roleBadge(board);
    const roleEl = badge ? h('span', { className: `pana-badge${badge.cls}` }, t(`role.${badge.role}`)) : null;
    let more = null;
    const items = cardMenuItems(t, board, { phone });
    if (items.length) {
      more = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-icon-button list-more',
        'aria-label': t('list.moreFor', { name: board.name }) }, icon('more-horizontal', 'pana-icon pana-icon--sm'));
      more.addEventListener('click', (e) => e.stopPropagation());
      const actions = { rename: onRename, duplicate: onDuplicate, delete: onDelete, refreshThumb: onRefreshThumb, access: onAccess };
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
          h('h2', { className: 'pana-card__title list-card__title', title: board.name,
            onClick: () => onOpen(board) }, board.name),
          more),
        h('p', { className: 'list-card__meta' }, t('list.edited', { when: ago(board.updated_at, lang) })),
        members || roleEl ? h('div', { className: 'list-card__foot' }, members, roleEl) : null));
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
  // The filter narrows the grid in place: only the cards are drawn again.
  const filter = pickedFilter(data);
  const grid = h('div', { className: 'list-cards' });
  let mark = 0; // the card layers start here in cardMenus
  const drawCards = (value) => {
    for (const el of cardMenus.splice(mark)) el.remove();
    const shown = filterBoards(boards, value);
    const count = header.querySelector('.list-count');
    if (count) count.textContent = boardCount(t, shown.length, boards.length);
    grid.replaceChildren(...(shown.length ? shown.map(card)
      : [h('div', { className: 'pana-empty-state list-filter-empty' },
        h('div', { className: 'pana-empty-state__text' },
          h('p', { className: 'pana-empty-state__description' }, t('list.filterEmpty'))))]));
  };
  const filterRow = h('div', { className: 'list-filter-row' },
    filterControl(t, data, filter, (value) => { setFilter(value); drawCards(value); }));
  mark = cardMenus.length;
  drawCards(filter);
  view.replaceChildren(header, filterRow, grid, versionFooter(t, data.version));
}
