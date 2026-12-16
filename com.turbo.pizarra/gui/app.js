// Boot, language, theme and routing (whiteboard-frontend.md, section 4).
// The board list is the start screen; ?board=<id> opens a board once it is found
// in the caller's own list; ?probe=1 opens the probe screen of step 1.
import { makeApi } from './api.js';
import { pickLanguage, makeT } from './i18n.js';
import { startProbe } from './probe.js';
import { boardSearch, pickStart } from './nav.js';
import {
  copyName, renderList, renderListFailure, renderListLoading, showTile, showTileState, tileOf,
} from './ui/list.js';
import { healThumbs, loadThumbs, makeThumbCache, refreshThumbnail } from './thumbs.js';
import { openNewBoard, openRename } from './ui/newboard.js';
import { openBoard } from './ui/board.js';
import { askMyName } from './ui/name.js';
import { maybeWelcome } from './ui/welcome.js';
import { openPeople } from './ui/people.js';
import { openMembers } from './ui/members.js';
import { openTrash } from './ui/trash.js';
import { confirmAction } from './ui/confirm.js';
import { toast, toastError } from './ui/notices.js';
import { makeClipboard } from './clipboard.js';
import { isPhone, watchPhone } from './phone.js';

// Every address parameter the GUI reads goes through here and is declared under
// "links" in manifest.json. Values are untrusted: only shown as text, or looked up.
export function params() {
  const q = new URLSearchParams(location.search);
  return { board: q.get('board'), probe: q.get('probe'), phone: q.get('phone') };
}

// The language a Pana saved for this person, null when none is set, or
// undefined when we could not tell (an older host without get_language, an
// error, or no answer within LANGUAGE_WAIT ms).
export const LANGUAGE_WAIT = 2500;
export async function savedLanguage(api, wait = LANGUAGE_WAIT) {
  let timer = null;
  try {
    const r = await Promise.race([api.getLanguage(), new Promise((ok) => { timer = setTimeout(() => ok(null), wait); })]);
    if (!r) return undefined;
    return r.lang || null;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

// The last answer of get_language, kept in this browser so boot never waits
// for it: 'none' when no language is set. localStorage may be closed to the frame.
const LANG_KEY = 'whiteboard.lang.v1';
export function cachedLanguage(store = globalThis.localStorage) {
  try { return store?.getItem(LANG_KEY) || null; } catch { return null; }
}
// Only a real answer is kept: undefined (no answer) leaves the cache as it is.
export function cacheLanguage(lang, store = globalThis.localStorage) {
  if (lang === undefined) return;
  try { store?.setItem(LANG_KEY, lang || 'none'); } catch { /* not kept */ }
}

export async function start(trick, { sdkUrl = '', sdkError = null } = {}) {
  const api = makeApi(trick);
  // The person's saved language (set by their Pana) wins over the browser's.
  // Known from an earlier visit: used at once and refreshed in the background
  // (a change shows on the next open). First visit: asked, at most LANGUAGE_WAIT.
  const cached = cachedLanguage();
  let saved;
  if (cached) {
    saved = cached === 'none' ? null : cached;
    savedLanguage(api).then(cacheLanguage);
  } else {
    saved = await savedLanguage(api);
    cacheLanguage(saved);
    saved = saved ?? null;
  }
  const lang = pickLanguage(navigator.languages || [navigator.language], saved);
  document.documentElement.lang = lang;
  const t = makeT(lang);
  const view = document.getElementById('view');
  const p = params();
  if (p.probe === '1') {
    startProbe({ view, api, t, lang, params: p, sdkUrl, sdkError });
    return;
  }

  const cameras = new Map(); // board id -> camera, kept while this tab is open
  // The in-memory clipboard: kept while this tab is open, so a copy on one
  // board pastes on another board of this host (whiteboard-frontend.md, section 13).
  const clipboard = makeClipboard();
  let screen = null;         // the open board, if any
  let screenId = null;       // its id
  // The phone view (phone.js): a change of device opens the board again in
  // the other view, at the same place.
  let phone = isPhone();
  document.body.classList.toggle('whiteboard-phone', phone);
  watchPhone((next) => {
    if (next === phone) return;
    phone = next;
    document.body.classList.toggle('whiteboard-phone', phone);
    if (screen && screenId) showBoard(screenId);
    else if (lastList) showList(lastList);
  });
  let listToken = 0;
  let lastList = null; // the list on screen, drawn again when the device changes
  const thumbs = makeThumbCache(); // the board card pictures this tab has (issue #117)
  // Board id -> thumb_version as last known here: from list_boards, and from the
  // pictures this tab saved (issue #118), which list_boards may not show yet.
  const thumbVersions = new Map();
  const savedHere = new Map();
  function noteThumbs(boards) {
    for (const b of boards || []) {
      const mine = savedHere.get(b.id);
      if (mine != null && (b.thumb_version == null || b.thumb_version < mine)) b.thumb_version = mine;
      else if (mine != null) savedHere.delete(b.id); // the host has it, or newer
      thumbVersions.set(b.id, b.thumb_version ?? null);
    }
  }
  // A board screen saved a picture: keep it, and show it at once if the list
  // is on screen already (the save may answer after list_boards).
  function onThumb(id, version, url, width = null) {
    thumbVersions.set(id, version);
    thumbs.markDrawn(id); // the list does not draw it again for a minute (issue #175)
    if (version == null) savedHere.delete(id);
    else savedHere.set(id, version);
    if (version != null && url) thumbs.put(id, version, url, width);
    if (screen || !lastList) return;
    const b = (lastList.boards || []).find((x) => x.id === id);
    if (!b) return;
    b.thumb_version = version;
    const tile = tileOf(view, id);
    if (tile) showTile(tile, version == null ? null : url);
  }

  function closeBoard() {
    lastList = null;
    screen?.destroy();
    screen = null;
    screenId = null;
    document.body.classList.remove('screen-board');
  }

  let loadError = null; // why the last list_boards failed
  async function loadBoards() {
    try {
      return await api.listBoards();
    } catch (err) {
      loadError = err;
      toastError(t, err);
      return null;
    }
  }

  function showListFailure(onRetry = () => showList()) {
    lastList = null;
    renderListFailure(view, t, loadError, onRetry);
  }

  async function showList(data) {
    closeBoard();
    const token = ++listToken;
    if (!data) {
      renderListLoading(view, t);
      data = await loadBoards();
    }
    if (token !== listToken || screen) return;
    if (!data) { showListFailure(); return; }
    noteThumbs(data.boards);
    lastList = data;
    renderList({
      view, t, lang, data, phone, thumbs,
      onOpen: (board) => {
        history.pushState({ board: board.id }, '', boardSearch(location.search, board.id));
        showBoard(board.id);
      },
      onNew: () => openNewBoard({ t, api, groups: data.groups || [], onCreated: (board) => {
        history.pushState({ board: board.id }, '', boardSearch(location.search, board.id));
        showBoard(board.id);
      }, onRefused: () => showList() }),
      onRename: (board) => openRename({ t, api, board, onRenamed: () => showList() }),
      onDuplicate: (board) => duplicateBoard(board),
      onDelete: (board) => deleteBoard(board),
      onRefreshThumb: (board) => refreshThumb(board),
      // "Who has access" from the card's menu (issue #185): the same panel as
      // on the board; the list loads again after a change or an error.
      onAccess: (board) => openMembers({ t, api, board, role: board.role, phone,
        onLeave: (err) => { toastError(t, err); showList(); },
        onRoleChanged: () => showList(),
        onClose: (changed) => { if (changed) showList(); } }),
      onTrash: () => openTrash({ t, api, onRestored: () => showList() }),
      // People and its Groups view: the Host only (step 17).
      onPeople: () => openPeople({ t, api, hostName: data.admin_name || '', onChanged: () => showList() }),
    });
    view.focus({ preventScroll: true });
    askNameOnce(data);
    // The pictures after the list, so it appears as fast as before. Then the
    // list heals up to three out-of-date pictures (issue #175); opening a
    // board or another list stops it.
    const stillWanted = () => token === listToken && !screen;
    loadThumbs({ api, boards: data.boards || [], cache: thumbs, stillWanted,
      show: (id, url) => { const tile = tileOf(view, id); if (tile) showTile(tile, url); } })
      .then(() => {
        if (!stillWanted()) return null;
        return healThumbs({ api, boards: data.boards || [], cache: thumbs, phone, t, stillWanted,
          // The tile of the list on screen now, maybe a newer one: a redraw
          // that ends after another list was drawn still clears its Skeleton.
          show: (id, state, url) => {
            const tile = !screen && tileOf(view, id);
            if (tile) showTileState(tile, state, url);
            const b = (data.boards || []).find((x) => x.id === id);
            if (b && state !== 'healing') thumbVersions.set(id, b.thumb_version ?? null);
          } });
      })
      .catch(() => {});
  }

  // "Refresh thumbnail" from the card menu (issue #117): never on a phone (the
  // menu has no item there). Draws the whole board here and sends it.
  async function refreshThumb(board) {
    if (phone) return;
    try {
      const reply = await refreshThumbnail({ api, boardId: board.id, t });
      thumbs.markDrawn(board.id);
      if (reply && reply.saved && reply.thumb_version != null) thumbs.put(board.id, reply.thumb_version, reply.url, reply.width);
      toast(t('list.thumbRefreshed'));
    } catch (err) {
      if (err && err.code) toastError(t, err);
      else toast(t('list.thumbFailed'));
    }
    showList();
  }

  // Duplicate from the card menu: the copy is named "<name> (copy)" and can be
  // renamed like any board. Content only: the caller owns the copy, with no
  // people and "No group" (step 17).
  async function duplicateBoard(board) {
    const name = copyName(t, board.name);
    try {
      await api.duplicateBoard(board.id, name);
      toast(t('list.duplicated'));
    } catch (err) {
      toastError(t, err);
    }
    showList();
  }

  // Delete from the card menu, after an AlertDialog. The board goes to Trash;
  // the Toast's Undo restores it at once.
  async function deleteBoard(board) {
    const yes = await confirmAction({ t, title: t('list.deleteTitle', { name: board.name }),
      text: t('list.deleteText'), confirmLabel: t('list.deleteConfirm'), destructive: true });
    if (!yes) return;
    try {
      await api.deleteBoard(board.id);
      toast(t('list.deleted', { name: board.name }), { action: t('common.undo'), onAction: async () => {
        try {
          await api.restoreBoard(board.id);
        } catch (err) {
          toastError(t, err);
        }
        showList();
      } });
    } catch (err) {
      toastError(t, err);
    }
    showList();
  }

  // A fallback only: the back end names every guest from the host's Circle or
  // their email (issue #65), so list_boards no longer answers my_name: null for
  // a guest. If it ever does, ask before anything else (whiteboard-frontend.md,
  // section 4, "Your name").
  let asking = false;
  function askNameOnce(data) {
    if (!data || data.is_host || data.my_name !== null || asking) return;
    asking = true;
    askMyName({ t, api, onDone: () => { asking = false; if (!screen) showList(); } });
  }

  function showBoard(id) {
    closeBoard();
    listToken++;
    document.body.classList.add('screen-board');
    screenId = id;
    screen = openBoard({
      view, api, t, lang, boardId: id,
      savedCamera: cameras.get(id),
      clipboard,
      phone,
      thumbVersion: thumbVersions.get(id) ?? null,
      onThumb,
      onDrawn: (boardId) => thumbs.markDrawn(boardId),
      onCamera: (cam) => cameras.set(id, cam),
      onLeave: (err) => leaveBoard(err),
    });
  }

  // The board closed itself (removed, in Trash, ...): back to the list, with a Toast.
  function leaveBoard(err) {
    closeBoard();
    if (err) toastError(t, err);
    if (history.state && history.state.board && window.navigation && navigation.canGoBack) {
      navigation.back(); // popstate shows the list
    } else {
      history.replaceState({}, '', boardSearch(location.search, null));
      showList();
    }
  }

  window.addEventListener('popstate', (e) => {
    const id = e.state && e.state.board;
    if (id) showBoard(id);
    else showList();
  });

  // The start decision. Retry after a failed start runs it again, so a
  // ?board= link still opens once the list loads.
  async function boot() {
    const token = ++listToken;
    renderListLoading(view, t);
    const data = await loadBoards();
    if (token !== listToken || screen) return;
    if (data) noteThumbs(data.boards);
    const first = pickStart(params(), data ? data.boards : null);
    if (first.screen === 'failed') {
      // The list did not load (offline, ...): ?board= stays in the address.
      showListFailure(boot);
      return;
    }
    if (first.screen === 'board') {
      history.replaceState({ board: first.board }, '', boardSearch(location.search, first.board));
      showBoard(first.board);
      askNameOnce(data);
      return;
    }
    history.replaceState({}, '', boardSearch(location.search, null));
    if (first.notice) toast(t(first.notice));
    showList(data);
    maybeWelcome(api, t);
  }

  await document.fonts?.ready;
  await boot();
}
