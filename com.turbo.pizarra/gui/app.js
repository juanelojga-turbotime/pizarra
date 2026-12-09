// Boot, language, theme and routing (whiteboard-frontend.md, section 4).
// The board list is the start screen; ?board=<id> opens a board once it is found
// in the caller's own list; ?probe=1 opens the probe screen of step 1.
import { makeApi } from './api.js';
import { pickLanguage, makeT } from './i18n.js';
import { startProbe } from './probe.js';
import { boardSearch, pickStart } from './nav.js';
import { copyGroup, copyName, renderList, renderListFailure, renderListLoading, showTile, tileOf } from './ui/list.js';
import { loadThumbs, makeThumbCache, refreshThumbnail } from './thumbs.js';
import { askForAccess } from './ui/access.js';
import { openNewBoard, openRename } from './ui/newboard.js';
import { openBoard } from './ui/board.js';
import { askMyName } from './ui/name.js';
import { openPeople } from './ui/people.js';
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

export async function start(trick, { sdkUrl = '', sdkError = null } = {}) {
  const lang = pickLanguage(navigator.languages || [navigator.language]);
  document.documentElement.lang = lang;
  const t = makeT(lang);
  const api = makeApi(trick);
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
  function onThumb(id, version, url) {
    thumbVersions.set(id, version);
    if (version == null) savedHere.delete(id);
    else savedHere.set(id, version);
    if (version != null && url) thumbs.put(id, version, url);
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
      onDuplicate: (board) => duplicateBoard(board, copyGroup(board, data)),
      onDelete: (board) => deleteBoard(board),
      onRefreshThumb: (board) => refreshThumb(board),
      onTrash: () => openTrash({ t, api, onRestored: () => showList() }),
      // A Group manager's People is the Groups view alone (issue #77).
      onPeople: () => openPeople({ t, api, lang, adminName: data.admin_name, isAdmin: !!data.is_admin,
        isHostOwner: data.is_host_owner ?? !!data.is_admin,
        myId: data.my_id || null, onChanged: () => showList() }),
      onAsk: async (note) => { await askForAccess({ t, api, note }); showList(); },
    });
    view.focus({ preventScroll: true });
    askNameOnce(data);
    // The pictures after the list, so it appears as fast as before.
    loadThumbs({ api, boards: data.boards || [], cache: thumbs,
      stillWanted: () => token === listToken && !screen,
      show: (id, url) => { const tile = tileOf(view, id); if (tile) showTile(tile, url); } });
  }

  // "Refresh thumbnail" from the card menu (issue #117): never on a phone (the
  // menu has no item there). Draws the whole board here and sends it.
  async function refreshThumb(board) {
    if (phone) return;
    try {
      await refreshThumbnail({ api, boardId: board.id, t });
      toast(t('list.thumbRefreshed'));
    } catch (err) {
      if (err && err.code) toastError(t, err);
      else toast(t('list.thumbFailed'));
    }
    showList();
  }

  // Duplicate from the card menu: the copy is named "<name> (copy)" and can be
  // renamed like any board. Content only; the caller owns the copy, in
  // `groupId` (the board's own Group when the caller is in it).
  async function duplicateBoard(board, groupId) {
    const name = copyName(t, board.name);
    try {
      await api.duplicateBoard(board.id, name, groupId || '');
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
    if (!data || (data.is_host_owner ?? data.is_admin) || data.my_name !== null || asking) return;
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
  }

  await document.fonts?.ready;
  await boot();
}
