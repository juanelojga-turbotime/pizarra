// Board card thumbnails in the list (issue #117, whiteboard-frontend.md,
// section 15, "Thumbnails"). The list asks list_boards first and draws at once;
// the pictures come after, from get_thumbnails, in batches of THUMB_BATCH, and
// are kept in this tab by board id and thumb_version, so a picture that has not
// changed is not fetched again. "Refresh thumbnail" in the card menu draws the
// board here (thumbdraw.js, the light theme's tokens) and sends it with
// save_thumbnail. A browser that changed a board also draws it when the person
// leaves the board or goes idle on it (issue #118, ui/board.js), when
// shouldDrawThumb says so. The parts with no DOM are exported for the tests.
//
// Until Pages (#83) exist the picture is the whole board. Once they do, it is
// the default Page: the board's Elements of that Page only.
import { THUMB_BATCH } from './limits.js';

// The pictures this tab has: `${board id}:${thumb_version}` -> a data: URL.
// Kept while the tab is open; a new thumb_version is a new key.
export function makeThumbCache() {
  const map = new Map();
  const key = (id, v) => `${id}:${v}`;
  return {
    get: (board) => (board.thumb_version == null ? null : map.get(key(board.id, board.thumb_version)) || null),
    has: (board) => board.thumb_version != null && map.has(key(board.id, board.thumb_version)),
    put: (id, version, url) => {
      // One picture per board: an older one is not needed again.
      for (const k of map.keys()) if (k.startsWith(`${id}:`)) map.delete(k);
      map.set(key(id, version), url);
    },
  };
}

// What the tile of `board` shows: 'image' when this tab has its picture,
// 'loading' (a Skeleton) when it has one to fetch, 'empty' (the placeholder)
// when the board has no picture.
export function tileState(board, cache) {
  if (board.thumb_version == null) return 'empty';
  return cache.has(board) ? 'image' : 'loading';
}

// The boards whose pictures must be fetched, in list order, in batches of
// THUMB_BATCH ids.
export function thumbBatches(boards, cache, size = THUMB_BATCH) {
  const ids = boards.filter((b) => tileState(b, cache) === 'loading').map((b) => b.id);
  const out = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

// Fetches the missing pictures, batch after batch, and calls show(id, url) for
// each that came (a board the host left out: show(id, null), so its tile
// shows the placeholder). Stops when stillWanted() says the list is gone.
export async function loadThumbs({ api, boards, cache, show, stillWanted = () => true }) {
  const wanted = new Map(boards.map((b) => [b.id, b.thumb_version]));
  for (const batch of thumbBatches(boards, cache)) {
    let reply;
    try {
      reply = await api.getThumbnails(batch);
    } catch {
      reply = { thumbnails: [] };
    }
    if (!stillWanted()) return;
    const got = new Set();
    for (const th of reply.thumbnails || []) {
      // A picture saved since list_boards is newer, and still the board's
      // picture: show it. An older one than the list names is not.
      const listed = wanted.get(th.board_id);
      if (listed == null || th.board_version < listed) continue;
      const url = `data:${th.type};base64,${th.image}`;
      cache.put(th.board_id, th.board_version, url);
      got.add(th.board_id);
      show(th.board_id, url);
    }
    for (const id of batch) if (!got.has(id)) show(id, null);
  }
}

// Who changes a board's content, and so may draw its picture.
const EDIT_ROLES = new Set(['editor', 'owner', 'group_manager', 'admin']);

// Should this browser draw and send the board's thumbnail now (issue #118)?
// Only when it changed the board itself (`changed`: Pana's changes from chat
// and other people's never count), the person may still edit (not a Viewer),
// it is not a phone, and the Board version moved past the stored picture's
// (`thumbVersion`, null when there is none). Changes not yet answered by the
// host (`pending`) move it too.
export function shouldDrawThumb({ changed, role, phone, version, thumbVersion, pending = false }) {
  if (!changed || phone || !EDIT_ROLES.has(role)) return false;
  if (pending) return true;
  if (version == null) return false;
  return thumbVersion == null || version > thumbVersion;
}

// "Refresh thumbnail": reads the whole board with the paged get_board, draws
// the picture and sends it. An empty board clears the picture. Resolves the
// save_thumbnail reply. The drawing modules are loaded here only, so the list
// stays as light as before for people who never refresh.
export async function refreshThumbnail({ api, boardId, t }) {
  const { thumbImage } = await import('./thumbdraw.js');
  let cursor = '';
  let asOf = null;
  const els = [];
  do {
    const page = await api.getBoard(boardId, cursor);
    if (asOf === null) asOf = page.as_of;
    els.push(...page.elements);
    cursor = page.next_cursor || '';
  } while (cursor);
  const out = thumbImage(els, t);
  if (!out) throw new Error('encode');
  return api.saveThumbnail(boardId, asOf, out.image);
}
