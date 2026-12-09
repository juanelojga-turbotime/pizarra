// Board card thumbnails in the list (issue #117, whiteboard-frontend.md,
// section 15, "Thumbnails"). The list asks list_boards first and draws at once;
// the pictures come after, from get_thumbnails, in batches of THUMB_BATCH, and
// are kept in this tab by board id and thumb_version, so a picture that has not
// changed is not fetched again. "Refresh thumbnail" in the card menu draws the
// board here (png.js renderThumbnail, the light theme's tokens) and sends it
// with save_thumbnail. The parts with no DOM are exported for the tests.
//
// The picture also keeps itself fresh (issue #118): a browser that sent changes
// to a board draws and sends it when the person leaves the board, and after
// THUMB_IDLE_MS idle on it (makeThumbKeeper, used by ui/board.js). The list
// shows that picture at once, from this tab's cache.
//
// Until Pages (#83) exist the picture is the whole board. Once they do, it is
// the default Page: the board's Elements of that Page only.
import { THUMB_BATCH, THUMB_IDLE_MS } from './limits.js';

// The pictures this tab has: `${board id}:${thumb_version}` -> a data: URL.
// Kept while the tab is open; a new thumb_version is a new key.
export function makeThumbCache() {
  const map = new Map();
  const newest = new Map(); // board id -> {version, url}
  const stamps = new Map(); // board id -> the count of puts when it was kept
  let puts = 0;
  const key = (id, v) => `${id}:${v}`;
  return {
    get: (board) => (board.thumb_version == null ? null : map.get(key(board.id, board.thumb_version)) || null),
    has: (board) => board.thumb_version != null && map.has(key(board.id, board.thumb_version)),
    // Keeps the newer picture: one drawn here on leaving a board may come
    // before an older one fetched for a list read earlier. Returns the url of
    // the board's picture now kept. `drawn`: drawn in this tab, not fetched
    // for a list; only those count for keptSince.
    put: (id, version, url, drawn = false) => {
      const have = newest.get(id);
      if (have && have.version > version) return have.url;
      // One picture per board: an older one is not needed again.
      for (const k of map.keys()) if (k.startsWith(`${id}:`)) map.delete(k);
      map.set(key(id, version), url);
      newest.set(id, { version, url });
      if (drawn) stamps.set(id, ++puts);
      return url;
    },
    // The newest picture this tab has of a board: {version, url}, or null.
    latest: (id) => newest.get(id) || null,
    // A mark to take before asking for the list: keptSince(id, mark) then
    // says whether the board's picture was drawn here after it.
    mark: () => puts,
    keptSince: (id, mark) => (stamps.get(id) || 0) > mark,
    // A picture cleared here (an emptied board).
    drop: (id) => {
      for (const k of map.keys()) if (k.startsWith(`${id}:`)) map.delete(k);
      newest.delete(id);
      stamps.delete(id);
    },
  };
}

// The list as list_boards gave it, with each board's thumb_version raised to
// the picture this tab drew after the list was read. No copy when nothing moved.
// `mark`: cache.mark() taken before list_boards was asked. A board the list
// gives no picture keeps none, unless this tab kept one after the mark: the
// host may have cleared an older picture (an emptied board) since this tab
// drew it; that older picture is dropped from the cache.
export function withFreshThumbs(boards, cache, mark = 0) {
  return boards.map((b) => {
    const have = cache.latest(b.id);
    if (!have) return b;
    if (b.thumb_version == null && !cache.keptSince(b.id, mark)) { cache.drop(b.id); return b; }
    const newer = b.thumb_version == null || have.version > b.thumb_version;
    return newer ? { ...b, thumb_version: have.version } : b;
  });
}

// Asks for the list with load(), taking the cache's mark first, so a picture
// drawn here while the call runs counts as newer. Resolves {data, mark}.
export async function readList(load, cache) {
  const mark = cache.mark();
  return { data: await load(), mark };
}

// The roles that change a board's content.
const EDITING = new Set(['editor', 'owner', 'group_manager', 'admin']);

// Should this browser draw the board's thumbnail now? Only a person who may
// change the board, not on a phone, who sent changes since the last picture
// drawn here, and when the Board version moved past the stored picture's
// (`unsent`: changes still to go, which the picture shows; that counts as moved).
export function shouldDrawThumb({ changed, unsent = false, version, thumbVersion, role, phone }) {
  if (phone || !EDITING.has(role) || !changed) return false;
  if (unsent) return true;
  if (version == null) return false;
  return thumbVersion == null || version > thumbVersion;
}

// Keeps one board's thumbnail fresh. No DOM. sent(): this browser's changes
// landed; restarts the idle timer. now(): draw if the rule says so (leaving,
// the tab hidden). stop(): no more timers. draw(version) sends the picture and
// resolves the save_thumbnail reply; a failed draw leaves the board changed.
export function makeThumbKeeper({
  role, phone = false, version, unsent = () => false, draw, thumbVersion = null,
  idleMs = THUMB_IDLE_MS, setTimer = setTimeout, clearTimer = clearTimeout,
}) {
  let changed = false;
  let timer = null;
  let running = null;
  let stopped = false;
  const stored = { version: thumbVersion };

  function now() {
    if (timer !== null) { clearTimer(timer); timer = null; }
    if (running) return running;
    const v = version();
    if (!shouldDrawThumb({ changed, unsent: unsent(), version: v, thumbVersion: stored.version, role: role(), phone })) {
      return Promise.resolve(null);
    }
    changed = false;
    running = (async () => {
      try {
        const reply = await draw(v);
        stored.version = reply && reply.thumb_version != null ? reply.thumb_version : v;
        return reply;
      } catch {
        changed = true;
        return null;
      } finally {
        running = null;
      }
    })();
    return running;
  }

  return {
    sent(n = 1) {
      if (stopped || n <= 0) return;
      changed = true;
      if (timer !== null) clearTimer(timer);
      timer = setTimer(() => { timer = null; now(); }, idleMs);
    },
    now,
    setThumbVersion(v) { stored.version = v; },
    stop() {
      stopped = true;
      if (timer !== null) { clearTimer(timer); timer = null; }
    },
    get changed() { return changed; },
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
      const url = cache.put(th.board_id, th.board_version, `data:${th.type};base64,${th.image}`);
      got.add(th.board_id);
      show(th.board_id, url);
    }
    for (const id of batch) if (!got.has(id)) show(id, null);
  }
}

// A Blob as base64, without the data: prefix.
export function blobBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// Draws elements `els` into a thumbnail: {image, type}, image base64 without
// the data: prefix, or {image: '', type: null} for an empty board. The drawing
// modules are loaded here only, so the list stays as light as before for
// people who never draw one.
export async function drawThumbnail(els, t) {
  const [{ renderThumbnail, encodeThumbnail }, { readLightTokens }, { drawnBox }, { arrowGeometry },
    { makeLayoutCache }] = await Promise.all([
    import('./png.js'), import('./canvas/tokens.js'), import('./canvas/scene.js'),
    import('./canvas/draw/arrow.js'), import('./text/layout.js')]);
  const tokens = readLightTokens();
  const measureCtx = document.createElement('canvas').getContext('2d');
  const layout = makeLayoutCache((font) => (s) => { measureCtx.font = font; return measureCtx.measureText(s).width; });
  const byId = new Map(els.map((el) => [el.id, el]));
  const box = (el) => drawnBox(el, layout, tokens);
  const boxOf = (id) => { const el = byId.get(id); return el && el.type !== 'arrow' ? box(el) : null; };
  const authorLabel = (el) => (el.author_via === 'pana'
    ? el.author_pana || t('who.pana', { name: el.author_name || t('who.someone') }) : el.author_name);
  const out = renderThumbnail(els, {
    tokens, layout, authorLabel, placeholder: '',
    arrowGeo: (el) => arrowGeometry(el, boxOf, layout, tokens), drawnBox: box,
  });
  if (!out) return { image: '', type: null };
  const enc = await encodeThumbnail(out.canvas);
  if (!enc) throw new Error('encode');
  return { image: await blobBase64(enc.blob), type: enc.type };
}

// Draws `els` and sends the picture as the one of Board version `version`.
// Resolves the save_thumbnail reply with `url`: the data: URL of the picture,
// or null when the board was empty and the picture cleared.
export async function sendThumbnail({ api, boardId, version, els, t }) {
  const { image, type } = await drawThumbnail(els, t);
  const reply = await api.saveThumbnail(boardId, version, image);
  return { ...reply, url: image ? `data:${type};base64,${image}` : null };
}

// "Refresh thumbnail": reads the whole board with the paged get_board, draws
// the picture and sends it. An empty board clears the picture. Resolves the
// save_thumbnail reply.
export async function refreshThumbnail({ api, boardId, t }) {
  let cursor = '';
  let asOf = null;
  const els = [];
  do {
    const page = await api.getBoard(boardId, cursor);
    if (asOf === null) asOf = page.as_of;
    els.push(...page.elements);
    cursor = page.next_cursor || '';
  } while (cursor);
  return sendThumbnail({ api, boardId, version: asOf, els, t });
}
