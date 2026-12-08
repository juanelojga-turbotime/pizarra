// The board screen (pizarra-frontend.md, sections 6 to 15; mockup Board.dc.html).
// It loads the board through get_board pages, then keeps it live with the sync
// loop: changes made here are drawn at once and sent; other people's changes,
// their presence and holds arrive with each pull. Stickies, shapes and text
// boxes can be placed, written in (bold, lists, links), selected, moved, nudged,
// resized, recoloured or filled, layered and deleted.
import { h, spinner } from './dom.js';
import { icon } from '../icons.js';
import { makeView } from '../canvas/view.js';
import { drawScene, drawnBox } from '../canvas/scene.js';
import { drawOverlay } from '../canvas/overlay.js';
import { readTokens, watchTheme } from '../canvas/tokens.js';
import { SpatialGrid } from '../canvas/grid.js';
import { fit, stepZoom, zoomAt, viewRect, toBoard } from '../canvas/camera.js';
import { stickyHeight, stickyLines, stickyWidth } from '../canvas/draw/sticky.js';
import { shapeHeight, shapeInk } from '../canvas/draw/shape.js';
import { laidOut } from '../canvas/draw/text.js';
import {
  isShape, hasText, textFrame, textBoxSize, shapeNeed, resizeBox, linkHit, TEXT_SIZES, lineHeight,
} from '../canvas/draw/frame.js';
import { attachHand } from '../tools/hand.js';
import { attachSelect, hitTest } from '../tools/select.js';
import { stickyAt, neighbour } from '../tools/sticky.js';
import { newShape, shapeBox } from '../tools/shape.js';
import { newTextBox } from '../tools/text.js';
import { makeLayoutCache } from '../text/layout.js';
import { textOf } from '../text/model.js';
import { openEditor } from '../text/editor.js';
import { makeStore } from '../store.js';
import { makeSync } from '../sync.js';
import { heldByOthers } from '../presence.js';
import { zAbove, zBelow } from '../ids.js';
import { MAX_SELECT, MAX_HOLDING, GLOW_MS, SHAPE_MIN } from '../limits.js';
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
  let lastFill = 'blue';
  const cleanups = [];
  const state = { drag: null, box: null, hover: null, create: null, resize: null };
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

  // The element being edited, with the text in its editor: the canvas grows a
  // shape or a text box as you type, before the text is sent.
  const live = (el) => (el && editor && el.id === editor.id ? { ...el, text: editor.text() } : el);
  const liveStore = { get: (id) => live(store.get(id)) };
  const skip = new Set();
  const canvas = makeView(area, {
    label: t('board.canvas'),
    drawScene: (ctx, cam, w, hh) => {
      skip.clear();
      if (state.drag) for (const id of state.drag.ids) skip.add(id);
      if (state.resize) skip.add(state.resize.el.id);
      drawScene(ctx, cam, w, hh, tokens, {
        visible: (rect) => [...grid.query(rect)].map((id) => live(store.get(id))).filter(Boolean),
        skip, editing: editor && editor.id, layout, authorLabel,
      });
    },
    drawOverlay: (ctx, cam, w, hh) => drawOverlay(ctx, cam, w, hh, tokens, {
      store: liveStore, selection, held, drag: state.drag, box: state.box, hover: state.hover,
      resize: state.resize, create: createBox(), editing: !!editor,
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
    canvas.overlay.style.cursor = tool === 'select' || tool === 'hand' ? '' : 'crosshair';
    if (tool !== 'select' && tool !== 'sticky') setSelection(new Set());
  }

  const who = makeWho({ t });
  cleanups.push(() => who.destroy());
  const options = makeOptions({
    t, view: canvas,
    onColor: (c) => { lastColor = c; applySelected((el) => ({ color: c }), 'sticky'); },
    onAuthor: (on) => applySelected((el) => ({ show_author: on, h: heightFor({ ...el, show_author: on }) }), 'sticky'),
    onFill: (f) => { lastFill = f; applySelected(() => ({ fill: f }), 'shape'); },
    onSize: (size) => applySelected((el) => ({ size, ...fitFields({ ...el, size }) }), 'text'),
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

  // The size fields an element's text asks for: a sticky's height, a shape's
  // height when its text no longer fits, a text box's width and height.
  function fitFields(el) {
    if (el.type === 'sticky') return { h: heightFor(el) };
    if (isShape(el)) return { h: shapeHeight(el, layout, tokens) };
    if (el.type === 'text') return textBoxSize(el, laidOut(el, layout, tokens).laid);
    return {};
  }

  // The fields of fitFields that differ from the element's.
  function changedFit(el) {
    const out = {};
    for (const [k, v] of Object.entries(fitFields(el))) if (v !== el[k]) out[k] = v;
    return out;
  }

  // The box of the shape or text box being drawn out, in board units.
  function createBox() {
    const c = state.create;
    if (!c) return null;
    if (c.tool === 'text') return { x: Math.min(c.x0, c.x1), y: Math.min(c.y0, c.y1), w: Math.abs(c.x1 - c.x0), h: Math.abs(c.y1 - c.y0) };
    return { ...shapeBox(c.x0, c.y0, c.x1, c.y1, c.square), type: c.tool };
  }

  // Where an element's text goes while its editor is open, given the height
  // the text takes there.
  function frameFor(el, textH) {
    if (isShape(el)) return textFrame(el, tokens.font, Math.max(el.h, shapeNeed(el.type, textH)));
    return textFrame(el, tokens.font);
  }

  function inkFor(el) {
    if (el.type === 'sticky') return tokens.onTints[el.color] || tokens.text;
    if (isShape(el)) return shapeInk(el, tokens);
    return tokens.text;
  }

  // An element resized from handle `key` by (dx, dy): what the overlay shows
  // and what is sent on release. A shape never gets shorter than its text; a
  // text box changes width only, and its height follows its lines.
  function resized(el, key, box, dx, dy, keep) {
    if (el.type === 'text') {
      const size = TEXT_SIZES[el.size] || TEXT_SIZES.medium;
      const b = resizeBox(box, key, dx, 0, size, false);
      const next = { ...el, x: b.x, w: b.w, fixed_width: true };
      return { ...next, ...textBoxSize(next, laidOut(next, layout, tokens).laid) };
    }
    const b = resizeBox(box, key, dx, dy, SHAPE_MIN, keep);
    const next = { ...el, ...b };
    return { ...next, h: shapeHeight(next, layout, tokens) };
  }

  function apply(changes) {
    if (!canEdit() || !changes.length) return;
    store.apply(changes);
    sync?.kick();
  }

  function applySelected(fieldsOf, kind) {
    const fits = (el) => (kind === 'shape' ? isShape(el) : el.type === kind);
    const changes = [...selection].map((id) => store.get(id)).filter((el) => el && !el.locked && fits(el))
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
    const show = canEdit() && !editor && !state.drag && !state.box && !state.resize && selection.size > 0;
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
    if (!el || !hasText(el) || !canEdit() || held.has(id) || el.locked) return;
    if (editor) closeEditor(true);
    setSelection(new Set([id]));
    const labels = { sticky: 'editor.label', text: 'editor.text' };
    editor = openEditor({
      view: canvas, el, t, label: t(labels[el.type] || 'editor.shape'), frameFor, inkFor,
      boxFor: (cur, text) => drawnBox({ ...cur, text }, layout, tokens),
      onInput: () => { canvas.markScene(); canvas.markOverlay(); },
      onText: (text) => {
        const cur = store.get(id);
        if (!cur) return;
        apply([{ op: 'set', id, fields: { text, ...changedFit({ ...cur, text }) } }]);
      },
      onClose: (saved, text) => {
        editor = null;
        const cur = store.get(id);
        // A text box left empty goes away.
        if (cur && cur.type === 'text' && !textOf(cur.text).trim() && !textOf(text).trim()) {
          apply([{ op: 'delete', id }]);
          setSelection(new Set());
        }
        canvas.markScene();
        canvas.markOverlay();
        refreshOptions();
        sync?.presenceChanged();
        area.focus({ preventScroll: true });
      },
      onQuickAdd: el.type === 'sticky' ? () => { const cur = store.get(id); if (cur) quickAdd(cur, 'right'); } : null,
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

  // The text and shape tools: a click at (bx, by), or the dragged box `drag`.
  // Then the tool goes back to Select.
  function placeAt(tool, bx, by, drag) {
    if (!canEdit()) return;
    toolbar.setTool('select');
    onTool('select');
    if (tool === 'text') {
      const lh = lineHeight(TEXT_SIZES.medium);
      const el = drag
        ? newTextBox(store, { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0) })
        : newTextBox(store, { x: bx, y: by - lh / 2 });
      create(el);
      return;
    }
    const box = drag ? shapeBox(drag.x0, drag.y0, drag.x1, drag.y1, drag.square) : shapeBox(bx, by, null, null);
    create(newShape(store, tool, box, lastFill));
  }

  // ---- links ----

  // The link under a board point, if any (not in the text being edited).
  function linkAtPoint(bx, by) {
    const el = hitTest(store, grid, bx, by, 0);
    if (!el || !hasText(el) || (editor && editor.id === el.id)) return null;
    const { frame, laid } = laidOut(el, layout, tokens, isShape(el) ? shapeHeight(el, layout, tokens) : undefined);
    return linkHit(frame, laid, bx, by);
  }

  function openLink(href) {
    // A real link with target=_blank, the way other tricks open links.
    const a = h('a', { href, target: '_blank', rel: 'noopener noreferrer', hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
  }

  const linkAnchor = h('span', { className: 'board-link-anchor', 'aria-hidden': 'true' });
  canvas.domLayer.append(linkAnchor);
  const linkTip = window.PanaTooltip?.attach(linkAnchor, '');
  cleanups.push(() => linkTip?.el?.remove());
  let tipHref = null;

  function boardPoint(e) {
    const r = canvas.overlay.getBoundingClientRect();
    return toBoard(canvas.camera, e.clientX - r.left, e.clientY - r.top);
  }

  // A viewer's click opens a link; an editor's Ctrl or Cmd plus click does. A
  // viewer's press goes on to the hand tool, so a drag that starts on a link
  // still pans; the link opens on release only if the pointer did not move.
  let linkPress = null;
  area.addEventListener('pointerdown', (e) => {
    linkPress = null;
    if (e.button !== 0 || e.target !== canvas.overlay || hand.isSpace()) return;
    if (canEdit() && !(e.ctrlKey || e.metaKey)) return;
    const href = linkAtPoint(...boardPoint(e));
    if (!href) return;
    if (!canEdit()) { linkPress = { id: e.pointerId, href, x: e.clientX, y: e.clientY }; return; }
    e.preventDefault();
    e.stopPropagation();
    openLink(href);
  }, true);
  area.addEventListener('pointerup', (e) => {
    const p = linkPress;
    linkPress = null;
    if (p && e.pointerId === p.id && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 3) openLink(p.href);
  }, true);

  area.addEventListener('pointermove', (e) => {
    if (e.target !== canvas.overlay || e.buttons) { area.classList.remove('board-area--link'); return; }
    const href = linkAtPoint(...boardPoint(e));
    area.classList.toggle('board-area--link', !!href && (!canEdit() || e.ctrlKey || e.metaKey));
    if (href !== tipHref) {
      tipHref = href;
      if (!href) { linkTip?.hide(); return; }
      const r = area.getBoundingClientRect();
      linkAnchor.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top + 8}px)`;
      linkTip?.setText(t(canEdit() ? 'link.openEditor' : 'link.open', { href }));
      linkTip?.show();
    }
  });
  area.addEventListener('pointerleave', () => { tipHref = null; linkTip?.hide(); area.classList.remove('board-area--link'); });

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
    setSelection, apply, edit, quickAdd, place, placeAt, showHeld, deleteSelection, resized,
    drawnBox: (el) => drawnBox(el, layout, tokens),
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
    editorText: () => (editor ? editor.text() : null),
    drawnBox: (id) => { const el = store.get(id); return el ? drawnBox(el, layout, tokens) : null; },
    linkAt: (bx, by) => linkAtPoint(bx, by),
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
