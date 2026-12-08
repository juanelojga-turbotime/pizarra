// The board screen (pizarra-frontend.md, sections 6 to 15; mockup Board.dc.html).
// It loads the board through get_board pages, then keeps it live with the sync
// loop: changes made here are drawn at once and sent; other people's changes,
// their presence and holds arrive with each pull. Stickies can be placed,
// written in, selected, moved, nudged, resized, recoloured, layered and deleted.
import { h, spinner } from './dom.js';
import { icon } from '../icons.js';
import { makeView } from '../canvas/view.js';
import { drawScene } from '../canvas/scene.js';
import { drawOverlay } from '../canvas/overlay.js';
import { readTokens, watchTheme } from '../canvas/tokens.js';
import { SpatialGrid } from '../canvas/grid.js';
import { fit, stepZoom, zoomAt, viewRect } from '../canvas/camera.js';
import { stickyHeight, stickyLines, stickyWidth } from '../canvas/draw/sticky.js';
import { attachHand } from '../tools/hand.js';
import { attachSelect } from '../tools/select.js';
import { stickyAt, neighbour } from '../tools/sticky.js';
import { makeLayoutCache } from '../text/layout.js';
import { plain, textOf } from '../text/model.js';
import { openEditor } from '../text/editor.js';
import { makeStore } from '../store.js';
import { makeSync } from '../sync.js';
import { heldByOthers } from '../presence.js';
import { zAbove, zBelow } from '../ids.js';
import { MAX_SELECT, MAX_HOLDING, GLOW_MS } from '../limits.js';
import { makeToolbar } from './toolbar.js';
import { makeZoom, makeBackToContent } from './zoom.js';
import { makeOptions, menuItems } from './options.js';
import { makeWho } from './who.js';
import { openMembers } from './members.js';
import { openRename } from './newboard.js';
import { banner, toast, toastError } from './notices.js';

// Errors that close the board and go back to the list.
export const LEAVE_CODES = new Set(['not_member', 'board_in_trash', 'identity_mismatch', 'not_found']);

// The box of an element, or null if it has none yet (arrows come in step 5).
export function boxOf(el) {
  const { x, y, w, h: hh } = el;
  return [x, y, w, hh].every(Number.isFinite) && w > 0 && hh > 0 ? { x, y, w, h: hh } : null;
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function openBoard({ view, api, t, lang, boardId, savedCamera, onCamera, onLeave, onRenamed }) {
  let alive = true;
  let tokens = readTokens();
  const grid = new SpatialGrid();
  const store = makeStore();
  let touched = !!savedCamera;
  let board = { id: boardId, name: '' };
  let role = null;
  let sync = null;
  let lastReply = null;
  let status = 'ok';
  let editor = null;
  let lastColor = 'yellow';
  const cleanups = [];
  const state = { drag: null, box: null, hover: null };
  let selection = new Set();
  let held = new Map();
  const glow = new Map();

  const canEdit = () => role === 'editor' || role === 'owner' || role === 'admin';

  // Text layout, measured with the canvas's own font.
  const measureCtx = document.createElement('canvas').getContext('2d');
  const layout = makeLayoutCache((font) => (s) => { measureCtx.font = font; return measureCtx.measureText(s).width; });
  const authorLabel = (el) => (el.author_via === 'pana' ? t('who.pana', { name: el.author_name || t('who.someone') }) : el.author_name);
  const nameTag = (p) => (p.via === 'pana' ? t('who.pana', { name: p.name || t('who.someone') }) : (p.name || t('who.someone')));

  const title = h('div', { className: 'board-title' });
  const topEnd = h('div', { className: 'board-top__end' });
  const notices = h('div', { className: 'board-notices' });
  const area = h('div', { className: 'board-area', tabindex: '0', 'aria-label': t('board.canvas') });
  const loading = h('div', { className: 'board-loading' }, spinner(t('common.loading')));
  const bottom = h('div', { className: 'board-bottom' });
  const root = h('div', { className: 'board' },
    h('div', { className: 'board-top' }, title, topEnd),
    notices, area, loading, bottom);
  view.replaceChildren(root);

  const skip = new Set();
  const canvas = makeView(area, {
    label: t('board.canvas'),
    drawScene: (ctx, cam, w, hh) => {
      skip.clear();
      if (state.drag) for (const id of state.drag.ids) skip.add(id);
      drawScene(ctx, cam, w, hh, tokens, {
        visible: (rect) => [...grid.query(rect)].map((id) => store.get(id)).filter(Boolean),
        skip, editing: editor && editor.id, layout, authorLabel,
      });
    },
    drawOverlay: (ctx, cam, w, hh) => drawOverlay(ctx, cam, w, hh, tokens, {
      store, selection, held, drag: state.drag, box: state.box, hover: state.hover,
      showPlus: canEdit() && !editor, canEdit: canEdit(),
      unsaved: status === 'ok' ? null : store.unsavedIds(), retryingLabel: t('sync.retrying'),
      glow, now: performance.now(), layout, authorLabel, nameTag,
    }),
  });
  cleanups.push(() => canvas.destroy());
  cleanups.push(watchTheme(() => { tokens = readTokens(); layout.clear(); canvas.markScene(); canvas.markOverlay(); }));

  let toolbar = makeToolbar({ t, role: 'viewer', onTool });
  toolbar.setDisabled(true);
  const hand = attachHand(canvas, area, { tool: () => toolbar.tool() });
  cleanups.push(() => hand.destroy());

  function onTool(tool) {
    hand.update();
    canvas.overlay.style.cursor = tool === 'sticky' ? 'crosshair' : '';
    if (tool !== 'select' && tool !== 'sticky') setSelection(new Set());
  }

  const who = makeWho({ t });
  cleanups.push(() => who.destroy());
  const options = makeOptions({
    t, view: canvas,
    onColor: (c) => { lastColor = c; applySelected((el) => ({ color: c })); },
    onAuthor: (on) => applySelected((el) => ({ show_author: on, h: heightFor({ ...el, show_author: on }) })),
    onMenu,
  });
  cleanups.push(() => options.destroy());

  // ---- the store, the grid and what is drawn ----

  store.onChange((ids) => {
    for (const id of ids) {
      const el = store.get(id);
      const box = el && boxOf(el);
      if (box) grid.set(id, box); else grid.delete(id);
      if (!el) { selection.delete(id); layout.forget(id); }
    }
    if (editor) {
      const el = store.get(editor.id);
      if (!el) closeEditor(false); else editor.update(el);
    }
    canvas.markScene();
    canvas.markOverlay();
    refreshOptions();
  });

  function heightFor(el) {
    return stickyHeight(stickyLines(el, layout, tokens).length, el.show_author);
  }

  function apply(changes) {
    if (!canEdit() || !changes.length) return;
    store.apply(changes);
    sync?.kick();
  }

  function applySelected(fieldsOf) {
    const changes = [...selection].map((id) => store.get(id)).filter((el) => el && !el.locked && el.type === 'sticky')
      .map((el) => ({ op: 'set', id: el.id, fields: fieldsOf(el) }));
    apply(changes);
  }

  function setSelection(next, live = false) {
    let ids = [...next].filter((id) => store.has(id) && !held.has(id));
    if (!live && ids.length > MAX_SELECT) {
      ids = ids.slice(0, MAX_SELECT);
      toast(t('select.capped', { n: MAX_SELECT }));
    }
    const changed = ids.length !== selection.size || ids.some((id) => !selection.has(id));
    selection = new Set(ids);
    if (changed) {
      if (editor && !selection.has(editor.id)) closeEditor(true);
      canvas.markOverlay();
      refreshOptions();
      if (!live) sync?.presenceChanged();
    }
  }

  function refreshOptions() {
    const show = canEdit() && !editor && !state.drag && !state.box && selection.size > 0;
    options.show(show ? [...selection].map((id) => store.get(id)).filter(Boolean) : []);
  }

  function holding() {
    if (!canEdit()) return [];
    const ids = new Set(selection);
    if (editor) ids.add(editor.id);
    return [...ids].slice(0, MAX_HOLDING);
  }

  // ---- editing text ----

  function edit(id) {
    const el = store.get(id);
    if (!el || !canEdit() || held.has(id) || el.locked) return;
    if (editor) closeEditor(true);
    setSelection(new Set([id]));
    editor = openEditor({
      view: canvas, el, tokens, label: t('editor.label'),
      onText: (s) => {
        const cur = store.get(id);
        if (!cur) return;
        const text = textOf(cur.text) === s ? cur.text : plain(s);
        const next = { ...cur, text };
        const fields = { text };
        const hh = heightFor(next);
        if (hh !== cur.h) fields.h = hh;
        apply([{ op: 'set', id, fields }]);
      },
      onClose: () => {
        editor = null;
        canvas.markScene();
        canvas.markOverlay();
        refreshOptions();
        sync?.presenceChanged();
        area.focus({ preventScroll: true });
      },
      onQuickAdd: () => { const cur = store.get(id); if (cur) quickAdd(cur, 'right'); },
    });
    canvas.markScene();
    refreshOptions();
    sync?.presenceChanged();
  }

  function closeEditor(save) {
    if (editor) editor.close(save);
  }

  function create(el) {
    apply([{ op: 'create', el }]);
    setSelection(new Set([el.id]));
    edit(el.id);
  }

  function quickAdd(el, side) {
    if (!canEdit()) return;
    create(neighbour(store, el, side));
  }

  function place(bx, by) {
    if (!canEdit()) return;
    create(stickyAt(store, bx, by, { color: lastColor, wide: false }));
  }

  function deleteSelection() {
    const ids = [...selection].filter((id) => { const el = store.get(id); return el && !el.locked; });
    if (!ids.length) return;
    closeEditor(false);
    apply(ids.map((id) => ({ op: 'delete', id })));
    setSelection(new Set());
    toast(ids.length === 1 ? t('select.deletedOne') : t('select.deleted', { n: ids.length }));
  }

  function onMenu(value) {
    const els = [...selection].map((id) => store.get(id)).filter((el) => el && !el.locked)
      .sort((a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : 0));
    if (value === 'delete') { deleteSelection(); return; }
    if (!els.length) return;
    const changes = [];
    if (value === 'front') {
      let top = store.zRange().top;
      for (const el of els) { top = zAbove(top); changes.push({ op: 'set', id: el.id, fields: { z: top } }); }
    } else if (value === 'back') {
      let low = store.zRange().bottom;
      for (const el of els.reverse()) { low = zBelow(low); changes.push({ op: 'set', id: el.id, fields: { z: low } }); }
    }
    apply(changes);
  }

  function showHeld(id) {
    const p = held.get(id);
    toast(t('error.held', { name: p ? nameTag(p) : t('who.someone') }));
  }

  const select = attachSelect({
    view: canvas, area, store, grid, state, held: { has: (id) => held.has(id) },
    get selection() { return selection; },
    tool: () => toolbar.tool(), isSpace: () => hand.isSpace(), canEdit,
    showPlus: () => canEdit() && !editor,
    setSelection, apply, edit, quickAdd, place, showHeld, deleteSelection,
    setWidth: (el, wide) => {
      const w = stickyWidth(wide);
      apply([{ op: 'set', id: el.id, fields: { wide, w, h: heightFor({ ...el, w }) } }]);
    },
    contextMenu: (x, y) => window.PanaContextMenu?.open(area, menuItems(t), onMenu, x, y),
    markScene: () => { canvas.markScene(); refreshOptions(); },
    markOverlay: () => canvas.markOverlay(),
  });
  cleanups.push(() => select.destroy());

  // ---- chrome ----

  const zoomTo = (z) => canvas.setCamera(zoomAt(canvas.camera, z, canvas.width / 2, canvas.height / 2), true);
  const fitAll = (byUser) => canvas.setCamera(fit([...grid.boxes.values()], canvas.width, canvas.height), byUser);
  const zoom = makeZoom({
    t, lang,
    onOut: () => zoomTo(stepZoom(canvas.camera.zoom, -1)),
    onIn: () => zoomTo(stepZoom(canvas.camera.zoom, 1)),
    onReset: () => zoomTo(1),
    onFit: () => fitAll(true),
  });
  const back = makeBackToContent({ t, onClick: () => fitAll(true) });
  bottom.append(back.el, h('div', { className: 'board-bottom__row' }, h('span'), toolbar.el, zoom.el));

  canvas.onCamera((cam, byUser) => {
    if (byUser) touched = true;
    zoom.update(cam.zoom);
    back.show(grid.size > 0 && grid.query(viewRect(cam, canvas.width, canvas.height)).size === 0);
    onCamera?.(cam);
  });

  area.addEventListener('keydown', (e) => {
    if (e.target !== area) return;
    if (select.key(e)) { e.preventDefault(); return; }
    if (e.shiftKey && e.code === 'Digit1' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      fitAll(true);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { toolbar.setTool(canEdit() ? 'select' : 'hand'); onTool(toolbar.tool()); return; }
    const tool = e.key.length === 1 ? toolbar.keyFor(e.key) : null;
    if (tool) { e.preventDefault(); toolbar.setTool(tool); onTool(tool); }
  });

  function renderToolbar() {
    const tb = makeToolbar({ t, role: role || 'viewer', onTool });
    toolbar.el.replaceWith(tb.el);
    toolbar = tb;
  }

  // pizarra-frontend.md, section 15: the board menu (rename for the owner and
  // the admin, members for everyone); who is here; "View only" for viewers.
  function renderChrome() {
    const items = [];
    if (role === 'owner' || role === 'admin') items.push({ label: t('board.rename'), value: 'rename' });
    items.push({ label: t('board.members'), value: 'members' });
    const trigger = h('button', { type: 'button', className: 'pana-button pana-button--ghost board-menu' },
      h('span', { className: 'board-name' }, board.name), icon('arrow-down-01', 'pana-icon pana-icon--sm'));
    window.PanaMenu?.attach(trigger, items, (value) => (value === 'rename' ? rename() : members()));
    title.replaceChildren(trigger);
    const membersButton = h('button', { type: 'button', className: 'pana-button pana-button--secondary', onClick: members },
      icon('user-group', 'pana-icon pana-icon--sm'), t('board.members'));
    topEnd.replaceChildren(who.el, membersButton);
    renderNotices();
  }

  function renderNotices() {
    const list = [];
    if (status === 'offline') list.push(banner(t('error.offline'), 'warning'));
    if (role === 'viewer') list.push(banner(t('board.viewOnly')));
    notices.replaceChildren(...list);
  }

  function rename() {
    openRename({ t, api, board, onRenamed: (b) => { board = { ...board, name: b.name }; renderChrome(); onRenamed?.(b); } });
  }
  function members() {
    // A role change (a handover) arrives with the next pull.
    openMembers({ t, api, board, role, onLeave: (err) => leave(err), onRoleChanged: () => sync?.hint() });
  }

  function leave(err) {
    if (!alive) return;
    onLeave(err);
  }

  function setRole(next) {
    if (next === role) return;
    const was = role;
    role = next;
    if (!canEdit()) {
      closeEditor(false);
      setSelection(new Set());
      store.dropAll();
      if (was) toast(t('board.nowViewer'));
    }
    renderToolbar();
    toolbar.setDisabled(false);
    renderChrome();
    canvas.markOverlay();
  }

  // ---- the sync loop ----

  function onReply(reply) {
    lastReply = reply;
    if (reply.role) setRole(reply.role);
    who.update(reply.presence || []);
    held = heldByOthers(reply);
    // Someone held first: drop it from my selection, and from the editor.
    const lost = [...selection].filter((id) => held.has(id));
    if (lost.length) {
      if (editor && lost.includes(editor.id)) closeEditor(false);
      setSelection(new Set([...selection].filter((id) => !held.has(id))));
      showHeld(lost[0]);
    }
    const start = performance.now();
    if (!reducedMotion()) {
      for (const c of reply.changes || []) if (c.via === 'pana' && !c.deleted && c.updated_by !== reply.me) glow.set(c.id, start);
      if (glow.size) animateGlow();
    }
    canvas.markOverlay();
  }

  let glowFrame = 0;
  function animateGlow() {
    if (glowFrame || !alive) return;
    glowFrame = requestAnimationFrame(() => {
      glowFrame = 0;
      const now = performance.now();
      for (const [id, s] of glow) if (now - s >= GLOW_MS) glow.delete(id);
      canvas.markOverlay();
      if (glow.size) animateGlow();
    });
  }

  function onRefused(refused) {
    const counts = {};
    for (const r of refused) counts[r.code] = (counts[r.code] || 0) + 1;
    const code = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const first = refused.find((r) => r.code === code);
    const p = first && held.get(first.id);
    toastError(t, { code }, { name: p ? nameTag(p) : t('who.someone') });
  }

  function startSync(since) {
    sync = makeSync({
      api, store, boardId, since,
      holding,
      hidden: () => document.hidden,
      onReply,
      onRefused,
      onStatus: (s) => { status = s; renderNotices(); canvas.markOverlay(); },
      onLeave: (err) => leave(err),
      onReload: () => reload(),
      onError: (err) => toastError(t, err),
    });
    cleanups.push(() => sync.stop());
    sync.start();
  }

  const onMessage = (e) => {
    if (e.data && e.data.type === 'mano-trick-data-changed') sync?.hint();
  };
  window.addEventListener('message', onMessage);
  cleanups.push(() => window.removeEventListener('message', onMessage));
  const onVisible = () => sync?.presenceChanged();
  document.addEventListener('visibilitychange', onVisible);
  cleanups.push(() => document.removeEventListener('visibilitychange', onVisible));
  const beforeUnload = (e) => {
    if (store.busy()) { e.preventDefault(); e.returnValue = ''; }
  };
  window.addEventListener('beforeunload', beforeUnload);
  cleanups.push(() => window.removeEventListener('beforeunload', beforeUnload));

  // ---- loading ----

  function showFailure(err) {
    loading.replaceChildren(h('div', { className: 'board-failure' },
      h('p', {}, t(err.code === 'offline' ? 'error.offline' : 'error.internal')),
      h('button', { type: 'button', className: 'pana-button pana-button--secondary', onClick: () => { loading.replaceChildren(spinner(t('common.loading'))); load(); } },
        t('common.retry'))));
  }

  async function pages(onPage) {
    let cursor = '';
    let first = null;
    do {
      const page = await api.getBoard(boardId, cursor);
      if (!alive) return null;
      if (!first) first = page;
      onPage(page, page === first);
      cursor = page.next_cursor || '';
    } while (cursor);
    return first;
  }

  // pizarra-frontend.md, section 8: page by page, drawn as they arrive, then
  // the sync loop starts with a catch-up pull from as_of.
  async function load() {
    if (loading.hidden) {
      loading.replaceChildren(spinner(t('common.loading')));
      loading.hidden = false;
    }
    let first;
    try {
      first = await pages((page, isFirst) => {
        if (isFirst) {
          board = { id: boardId, name: page.board.name };
          role = null;
          setRole(page.role);
          toolbar.setDisabled(true);
        }
        store.merge(page.elements);
        if (isFirst) canvas.setCamera(savedCamera || fit([...grid.boxes.values()], canvas.width, canvas.height));
      });
    } catch (err) {
      if (!alive) return;
      if (LEAVE_CODES.has(err.code)) { leave(err); return; }
      showFailure(err);
      return;
    }
    if (!first) return;
    if (!touched) canvas.setCamera(fit([...grid.boxes.values()], canvas.width, canvas.height));
    else canvas.setCamera(canvas.camera);
    loading.hidden = true;
    toolbar.setDisabled(false);
    performance.mark('pizarra:open'); // open to tools on; the speed script reads it
    area.focus({ preventScroll: true });
    startSync(first.as_of);
  }

  // reload: true. Load the pages again in the background; what is unsent stays
  // on top. A Spinner shows only after a second.
  async function reload() {
    const slow = setTimeout(() => { loading.replaceChildren(spinner(t('common.loading'))); loading.hidden = false; }, 1000);
    const all = [];
    try {
      const first = await pages((page) => all.push(...page.elements));
      if (!first) return;
      store.replaceAll(all);
      setRole(first.role);
      sync.resume(first.as_of);
    } catch (err) {
      if (LEAVE_CODES.has(err.code)) leave(err);
      else setTimeout(() => alive && reload(), 2000);
    } finally {
      clearTimeout(slow);
      loading.hidden = true;
    }
  }

  // A read-only view for the browser tests: the canvas is opaque to them.
  window.pizarraDebug = {
    elements: () => [...store.all()].map((el) => ({ ...el })),
    selection: () => [...selection],
    held: () => Object.fromEntries([...held].map(([id, p]) => [id, p.name])),
    presence: () => (lastReply ? lastReply.presence : []),
    camera: () => ({ ...canvas.camera }),
    hover: () => state.hover,
    zoomTo: (z) => zoomTo(z),
    // Put this board point in the middle of the screen, at the current zoom.
    lookAt: (bx, by) => {
      const z = canvas.camera.zoom;
      canvas.setCamera({ ...canvas.camera, x: bx - canvas.width / 2 / z, y: by - canvas.height / 2 / z }, true);
    },
    role: () => role,
    status: () => status,
    version: () => (sync ? sync.version : null),
    editing: () => (editor ? editor.id : null),
    busy: () => store.busy(),
    frames: () => canvas.frameTimes(),
  };
  cleanups.push(() => { delete window.pizarraDebug; });

  load();

  return {
    destroy() {
      closeEditor(true);
      sync?.flush(); // leaving with unsent changes: send them one last time
      alive = false;
      if (glowFrame) cancelAnimationFrame(glowFrame);
      for (const fn of cleanups.reverse()) fn();
    },
  };
}
