// The board list, Whiteboard's home screen (whiteboard-frontend.md, section 15;
// mockup Main.dc.html). One 624 px column, a Card per board under a heading per
// Group (issue #78), an EmptyState when there are none, a Skeleton while loading.
// "New board" for the admin and anyone in a Group; a "More" menu beside it
// holds "People" (the admin and Group managers) and "Trash" (them and owners
// with a board in Trash). Each
// card's Dropdown has rename, duplicate and delete for the owner, the board's
// Group managers and the admin; duplicate also needs a Group for the copy,
// because it creates a board. A person in no Group reads the access message
// (ui/access.js, issue #81) and can ask from here; the admin and the Group
// managers see the request in People. Each card shows the board's
// other Members as a small AvatarGroup (issue #115), and starts with a 96x54
// tile: the board's thumbnail, a Skeleton while it loads, or a placeholder
// (issue #117; the pictures load after the list, in thumbs.js).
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
// "+N" with the remaining names: at most TIP_NAMES of them, then "and N more",
// so a board with 100 Members gets a short tooltip. Each avatar is the
// person's initial in their presence colour, as in "Who is here". Null when
// the board is shared with nobody else. No DOM: tests import it.
export const MEMBERS_SHOWN = 3;
export const TIP_NAMES = 10;
export function memberRow(t, members = []) {
  if (!members.length) return null;
  const named = members.map((m) => ({ name: m.name || t('who.someone'), color: m.color }));
  const avatars = named.slice(0, MEMBERS_SHOWN).map((m) => ({ ...m, initial: ([...m.name.trim()][0] || '?').toUpperCase() }));
  const rest = named.slice(MEMBERS_SHOWN).map((m) => m.name);
  const tipped = rest.slice(0, TIP_NAMES).join(', ');
  const names = rest.length > TIP_NAMES ? t('list.namesMore', { names: tipped, n: rest.length - TIP_NAMES }) : tipped;
  return { avatars, more: rest.length ? { text: `+${rest.length}`, names } : null };
}

// The card's tile (issue #117), 96x54 at the start of the row: the picture,
// a Skeleton while it loads, or the placeholder with the board icon. Hidden
// from screen readers: the card link names the board.
export function thumbTile(board, cache) {
  const tile = h('div', { className: 'list-card__thumb', 'aria-hidden': 'true', 'data-board': board.id });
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

// Puts the picture in a tile, or the placeholder when url is null.
export function showTile(tile, url) {
  if (url) {
    tile.replaceChildren(h('img', { className: 'list-card__thumb-img', src: url, alt: '', draggable: 'false' }));
  } else {
    tile.replaceChildren(icon('grid-view', 'pana-icon pana-icon--lg pana-icon--secondary'));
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
  const first = names.slice(0, MEMBERS_SHOWN);
  const rest = names.length - first.length;
  const list = rest > 0 ? t('list.namesMore', { names: first.join(', '), n: rest })
    : first.length === 1 ? first[0]
      : t('list.namesLast', { names: first.slice(0, -1).join(', '), last: first[first.length - 1] });
  return t('list.sharedWith', { name: board.name, names: list });
}

// The card menus of the last render: the design system adds their popups to
// <body>, so each render drops the ones before it.
let cardMenus = [];

export function renderList({ view, t, lang, data, phone = false, thumbs, onOpen, onNew, onRename, onDuplicate, onDelete,
  onRefreshThumb, onTrash, onPeople, onAsk }) {
  for (const el of cardMenus) el.remove();
  cardMenus = [];
  const { boards, is_admin: isAdmin, admin_name: adminName } = data;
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
    view.replaceChildren(header, h('div', { className: 'pana-empty-state' },
      h('div', { className: 'pana-empty-state__icon', 'aria-hidden': 'true' }, icon('grid-view', 'pana-icon pana-icon--lg pana-icon--secondary')),
      h('div', { className: 'pana-empty-state__text' },
        h('h2', { className: 'pana-empty-state__title' }, t(manages ? 'list.emptyManagerTitle' : 'list.emptyGuestTitle')),
        h('p', { className: 'pana-empty-state__description' }, t(!manages ? 'list.emptyGuest' : phone ? 'list.emptyPhone' : 'list.emptyManager'))),
      canCreate ? h('div', { className: 'pana-empty-state__actions' },
        h('button', { type: 'button', className: 'pana-button pana-button--primary', onClick: onNew }, t('list.new'))) : null),
      versionFooter(t, data.version));
    return;
  }

  // "Hosted by you" only for the Host owner, not for another admin (issue #122).
  const who = (data.is_host_owner ?? isAdmin) ? t('list.hostedByYou') : adminName ? t('list.hostedBy', { name: adminName }) : t('list.hostedByAdmin');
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
    return h('div', { className: 'pana-card pana-card--clickable pana-card--low list-card' },
      target,
      thumbs ? thumbTile(board, thumbs) : null,
      h('div', { className: 'list-card__main' },
        h(headed ? 'h3' : 'h2', { className: 'pana-card__title list-card__title' }, board.name),
        h('p', { className: 'list-card__meta' }, `${who} · ${t('list.edited', { when: ago(board.updated_at, lang) })}`)),
      h('div', { className: 'list-card__end' }, avatarRow(board), roleBadge, more));
  };
  // The Member row: not focusable and hidden from screen readers (the card
  // link's label says the same); a click opens the board, like the card.
  const avatarRow = (board) => {
    const row = memberRow(t, board.members);
    if (!row) return null;
    const tip = (el, text) => {
      const api = window.PanaTooltip?.attach(el, text);
      if (api?.el) cardMenus.push(api.el);
      el.removeAttribute('tabindex');
      el.removeAttribute('data-pana-tooltip-focus');
    };
    const items = row.avatars.map((m) => {
      const a = h('span', { className: `pana-avatar board-who__avatar board-who__avatar--${m.color}` },
        h('span', { className: 'pana-avatar__initials' }, m.initial));
      tip(a, m.name);
      return a;
    });
    if (row.more) {
      const more = h('span', { className: 'pana-avatar-group__more' }, row.more.text);
      tip(more, row.more.names);
      items.push(more);
    }
    return h('div', { className: 'pana-avatar-group pana-avatar-group--sm list-card__members', 'aria-hidden': 'true',
      onClick: () => onOpen(board) }, items);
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
  view.replaceChildren(header, accessBanner({ t, data, phone, onAsk }), cardList, footer);
}
