// Board card thumbnails in the list (issue #117, whiteboard-frontend.md,
// section 15, "Thumbnails"). The list asks list_boards first and draws at once;
// the pictures come after, from get_thumbnails, in batches of THUMB_BATCH, and
// are kept in this tab by board id and thumb_version, so a picture that has not
// changed is not fetched again. "Refresh thumbnail" in the card menu draws the
// board here (thumbdraw.js, the light theme's tokens) and sends it with
// save_thumbnail. A browser that changed a board also draws it when the person
// leaves the board or goes idle on it (issue #118, ui/board.js), when
// shouldDrawThumb says so. The list heals itself (issue #175): after its
// pictures load, healThumbs redraws up to THUMB_HEAL_MAX out-of-date ones
// (needsRedraw), one after another, with a Skeleton on each card meanwhile.
// The parts with no DOM are exported for the tests.
//
// Until Pages (#83) exist the picture is the whole board. Once they do, it is
// the default Page: the board's Elements of that Page only.
import { THUMB_BATCH, THUMB_HEAL_MAX, THUMB_RECENT_MS, THUMB_SMALL_W } from './limits.js';

// The pictures this tab has: `${board id}:${thumb_version}` -> {url, width}
// (a data: URL, and the picture's width in pixels, or null when unknown).
// Kept while the tab is open; a new thumb_version is a new key. It also keeps
// when this tab last drew each board (markDrawn) and which boards the list is
// redrawing now (setHealing), for the healing (issue #175).
export function makeThumbCache() {
  const map = new Map();
  const drawn = new Map();
  const healing = new Set();
  const key = (id, v) => `${id}:${v}`;
  const entry = (board) => (board.thumb_version == null ? null : map.get(key(board.id, board.thumb_version)) || null);
  return {
    get: (board) => entry(board)?.url || null,
    width: (board) => entry(board)?.width ?? null,
    has: (board) => board.thumb_version != null && map.has(key(board.id, board.thumb_version)),
    put: (id, version, url, width = null) => {
      // One picture per board: an older one is not needed again.
      for (const k of map.keys()) if (k.startsWith(`${id}:`)) map.delete(k);
      map.set(key(id, version), { url, width });
    },
    markDrawn: (id, at = Date.now()) => drawn.set(id, at),
    drawnAt: (id) => drawn.get(id) ?? null,
    setHealing: (id, on) => (on ? healing.add(id) : healing.delete(id)),
    healing: (id) => healing.has(id),
  };
}

// What the tile of `board` shows: 'healing' (a Skeleton) while the list
// redraws its picture, 'image' when this tab has its picture, 'loading' (a
// Skeleton) when it has one to fetch, 'empty' (the placeholder) when the
// board has no picture.
export function tileState(board, cache) {
  if (cache.healing(board.id)) return 'healing';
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
      cache.put(th.board_id, th.board_version, url, imageWidth(th.type, th.image));
      got.add(th.board_id);
      show(th.board_id, url);
    }
    for (const id of batch) if (!got.has(id)) show(id, null);
  }
}

// The width in pixels of a base64 WebP or JPEG, read from its header, or null.
// Tells a picture drawn before issue #173 (192 wide) from a new one.
export function imageWidth(type, b64) {
  let b;
  try {
    const bin = atob(String(b64 || '').slice(0, 4096));
    b = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const u16le = (i) => b[i] | (b[i + 1] << 8);
  const tag = (i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  if (type === 'image/webp' && b.length >= 30 && tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    const chunk = tag(12);
    if (chunk === 'VP8 ') return u16le(26) & 0x3fff;
    if (chunk === 'VP8L') return 1 + (((b[22] & 0x3f) << 8) | b[21]);
    if (chunk === 'VP8X') return 1 + (b[24] | (b[25] << 8) | (b[26] << 16));
    return null;
  }
  if (type === 'image/jpeg' && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return (b[i + 7] << 8) | b[i + 8];
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return null;
}

// Who changes a board's content, and so may draw its picture.
const EDIT_ROLES = new Set(['editor', 'owner', 'group_manager', 'admin']);

// Is the board's picture out of date, so that the list should redraw it
// (issue #175)? Only for a person who may edit it (not a Viewer), not on a
// phone, on a board with Elements that this tab did not draw in the last
// THUMB_RECENT_MS; and then when it has no picture, its picture's Board version
// is older than the board's, or the picture this tab fetched is narrower than
// THUMB_SMALL_W (drawn before #173; a 320x180 fallback is not redrawn).
export function needsRedraw(board, { cache, phone, now = Date.now() }) {
  if (phone || !EDIT_ROLES.has(board.role) || !(board.element_count > 0)) return false;
  const drawn = cache.drawnAt(board.id);
  if (drawn != null && now - drawn < THUMB_RECENT_MS) return false;
  if (board.thumb_version == null) return true;
  if (board.board_version != null && board.thumb_version < board.board_version) return true;
  const w = cache.width(board);
  return w != null && w < THUMB_SMALL_W;
}

// The list heals itself (issue #175): the first THUMB_HEAL_MAX boards whose
// picture is out of date, in list order (latest edited first), redrawn one
// after another as "Refresh thumbnail" does. show(id, state, url) paints a
// tile: 'healing' (a Skeleton) during the redraw, then 'image' with the new
// picture, or the old picture or 'empty' again when the redraw failed (it is
// not tried again in this visit: the next list may). Stops when stillWanted()
// says the list is gone: a redraw on its way is dropped before it is sent.
export async function healThumbs({ api, boards, cache, phone, t, show, stillWanted = () => true,
  draw = null, now = () => Date.now() }) {
  const picks = boards.filter((b) => needsRedraw(b, { cache, phone, now: now() })).slice(0, THUMB_HEAL_MAX);
  for (const board of picks) {
    if (!stillWanted()) return;
    cache.setHealing(board.id, true);
    show(board.id, 'healing', null);
    try {
      const reply = await refreshThumbnail({ api, boardId: board.id, t, stillWanted, draw });
      cache.markDrawn(board.id, now());
      if (reply && reply.saved) {
        board.thumb_version = reply.thumb_version;
        if (reply.thumb_version != null) cache.put(board.id, reply.thumb_version, reply.url, reply.width ?? null);
      }
    } catch {
      // Left for the next list.
    } finally {
      cache.setHealing(board.id, false);
      const url = cache.get(board);
      show(board.id, url ? 'image' : 'empty', url);
    }
  }
}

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
// save_thumbnail reply, with the picture's url and width. The list's healing
// uses it too, and passes stillWanted: once the list is gone it stops between
// pages and sends nothing. The drawing modules are loaded here only, so the
// list stays as light as before for people who never refresh (`draw`, the
// drawing, is thumbImage unless a test gives another).
export async function refreshThumbnail({ api, boardId, t, stillWanted = () => true, draw = null }) {
  const thumbImage = draw || (await import('./thumbdraw.js')).thumbImage;
  let cursor = '';
  let asOf = null;
  const els = [];
  do {
    if (!stillWanted()) throw new Error('gone');
    const page = await api.getBoard(boardId, cursor);
    if (asOf === null) asOf = page.as_of;
    els.push(...page.elements);
    cursor = page.next_cursor || '';
  } while (cursor);
  if (!stillWanted()) throw new Error('gone');
  const out = thumbImage(els, t);
  if (!out) throw new Error('encode');
  const reply = await api.saveThumbnail(boardId, asOf, out.image);
  return { ...reply, url: out.url, width: out.width ?? null };
}
