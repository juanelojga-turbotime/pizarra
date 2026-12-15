// The board screen (whiteboard-frontend.md, sections 6 to 15; mockup Board.dc.html).
// It loads the board through get_board pages, then keeps it live with the sync
// loop: changes made here are drawn at once and sent; other people's changes,
// their presence and holds arrive with each pull. Stickies, shapes and text
// boxes can be placed, written in (bold, lists, links), selected, moved, nudged,
// resized, recoloured or filled, layered and deleted. Arrows join them, follow
// their ends, carry a label, and keep a free end when an end's element goes.
// Sections sit behind, carry what is inside their frame when they move, and
// have a name and a colour; any element can be locked and unlocked (step 6).
// Tables hold text cells, gain and lose rows and columns, and resize by their
// column lines. A voting round puts everyone in voting mode, where a click
// votes (ui/vote.js). Undo and redo cover every change made here (history.js);
// copy, paste and duplicate go through the in-memory clipboard app.js holds
// (clipboard.js). Step 12: PNG export (png.js, ui/export.js), the shortcuts
// panel (ui/help.js), first-use tips (ui/tips.js), the hint on an empty board,
// the hidden list (ui/mirror.js), and the read-only phone view (`phone`:
// no tools, no selection, no editor; pinch to zoom, a tap opens a link).
import { h, spinner, popupBag } from './dom.js';
import { icon } from '../icons.js';
import { makeView } from '../canvas/view.js';
import { drawScene, drawnBox, byZ, drawOrder, drawElement } from '../canvas/scene.js';
import { drawOverlay, SELECTION_BLUE } from '../canvas/overlay.js';
import { makeClearance } from './clear.js';
import { readTokens, watchTheme } from '../canvas/tokens.js';
import { SpatialGrid } from '../canvas/grid.js';
import { makePlacing, boxOf } from '../canvas/placing.js';
import { snapCandidates, unionBox } from '../canvas/snap.js';
import { fit, fitReadable, stepZoom, zoomAt, viewRect, toBoard, toScreen } from '../canvas/camera.js';
import { stickyHeight, stickyLines, stickyWidth } from '../canvas/draw/sticky.js';
import { shapeHeight, shapeInk } from '../canvas/draw/shape.js';
import { laidOut } from '../canvas/draw/text.js';
import { arrowGeometry } from '../canvas/draw/arrow.js';
import { nameBox as sectionNameBox, nameFont, onBorder } from '../canvas/draw/section.js';
import {
  tableGeometry, tableSize, cellAt, cellFrame, tableChrome, chromeAt, plusHover, cellInk, cellSize,
} from '../canvas/draw/table.js';
import { distToRoute } from '../canvas/route.js';
import {
  isShape, hasText, textFrame, textBoxSize, shapeNeed, resizeBox, linkHit, TEXT_SIZES, lineHeight,
} from '../canvas/draw/frame.js';
import { attachHand } from '../tools/hand.js';
import { attachSelect, hitTest } from '../tools/select.js';
import { stickyAt, toolAfterEscape } from '../tools/sticky.js';
import { quickAddParts } from '../tools/quickadd.js';
import { newShape, shapeBox } from '../tools/shape.js';
import { newTextBox } from '../tools/text.js';
import { endAt as arrowEndAt, endFields, boxFields, newArrow, movedArrow, freeEnds } from '../tools/arrow.js';
import { newSection, sectionBox, sectionAround, contentsOf } from '../tools/section.js';
import { openSectionName } from './sectionname.js';
import { newTable, attachTablePicker, attachTable, mergeCells, firstCell, nextCell, insertChange, tableAction, cellKey, mergeCellStyles,
  cellIndex, rangeBounds, rangeKeys, stepCell, rangeTsv, parseTsv, pastePlan } from '../tools/table.js';
import { makeLayoutCache } from '../text/layout.js';
import { textOf, plain } from '../text/model.js';
import { openEditor } from '../text/editor.js';
import { makeStore } from '../store.js';
import { makeHistory, didText } from '../history.js';
import { makeClipboard, copyItems, plainText, boundsOf, pasteChanges, pastedText } from '../clipboard.js';
import { makeSync } from '../sync.js';
import { shouldDrawThumb } from '../thumbs.js';
import { thumbImage } from '../thumbdraw.js';
import { THUMB_IDLE_MS, UNDO_HINT_MS, UNDO_CONFLICT_MS, UNDO_NAME_MAX } from '../limits.js';
import { heldByOthers, tintOf } from '../presence.js';
import { zAbove, zBelow, newId } from '../ids.js';
import {
  MAX_SELECT, MAX_HOLDING, GLOW_MS, GHOST_MS, SHAPE_MIN, SECTION_MIN, HANDLE_PX, ATTACH_PX, DOT_SNAP_PX, SNAP_MAX_CANDIDATES, LABEL_FONT,
  STRIP_PX, STRIP_GAP_PX, TABLE_PLUS_R, DOT_SPACING, MAX_ELEMENTS, PASTE_WAIT_MS, TABLE_FONT,
} from '../limits.js';
import { makeToolbar } from './toolbar.js';
import { makeZoom, makeBackToContent } from './zoom.js';
import { makeOptions, cellPicks, menuItems, emptyMenuItems } from './options.js';
import { makeWho } from './who.js';
import { openMembers } from './members.js';
import { makeBoardMenu } from './menu.js';
import { openRename } from './newboard.js';
import { banner, loadFailure, toast, toastError } from './notices.js';
import { makeBoardTimer } from './timer.js';
import { makeVoting } from './vote.js';
import { openResults } from './voteresults.js';
import { VOTABLE, voteTarget, topIds, makeHeartMotion } from '../canvas/draw/vote.js';
import { boardReadOnly, makeGraceSend, voteCursor } from '../votemode.js';
import { heartCursor } from './votecursor.js';
import { openHelp } from './help.js';
import { showTips, VOTE_TIP } from './tips.js';
import { boardKeySource } from './keys.js';
import { makeMirror, mirrorName } from './mirror.js';
import { openExport } from './export.js';
import { renderPng, download, fileName } from '../png.js';
import { centreInside } from '../canvas/draw/section.js';
import { applyGlow, planReveal } from './glow.js';

// Errors that close the board and go back to the list.
export const LEAVE_CODES = new Set(['not_member', 'board_in_trash', 'identity_mismatch', 'not_found']);

// The stored box of an element, or null if it has none. An arrow's box comes
// from its route instead (arrowGeo).
export { boxOf };

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function openBoard({ view, api, t, lang, boardId, savedCamera, onCamera, onLeave, onRenamed, clipboard = makeClipboard(), phone = false,
  thumbVersion = null, onThumb = () => {}, onDrawn = () => {} }) {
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
  let lastStyle = 'straight';
  let lastSection = 'blue';
  let naming = null;            // the open name field of a section
  const sections = new Set();   // ids of the live sections, for their names
  const cleanups = [];
  const state = { drag: null, box: null, hover: null, create: null, resize: null, arrow: null, plus: null, plusSide: null,
    table: { part: null, cell: null, focus: null, picked: false, hover: null } };
  let cellClip = null; // the text of the last cells copied, for a paste the frame does not pass on
  // The key of the table cell the editor is open on, if it is on one.
  let cellEdit = null;
  let selection = new Set();
  let held = new Map();
  const glow = new Map();
  // Undo and redo of my own changes on this board (whiteboard-frontend.md, section 12).
  const history = makeHistory({
    get: (id) => store.get(id),
    send: (changes) => { store.apply(changes); sync?.kick(); noteChange(); },
    blocked: (id) => held.has(id),
  });
  let editSession = 0;          // each opened editor's changes join one step

  // The board card thumbnail (issue #118; whiteboard-frontend.md, section 15,
  // "Thumbnails"). This browser draws it when the person leaves the board or
  // after THUMB_IDLE_MS with no change of theirs, but only after a change of
  // their own (Pana's from chat and other people's do not count) and when the
  // Board version moved past the stored picture's (`thumbVersion`, from the list).
  let thumbChanged = false;
  let thumbTimer = null;
  function noteChange() {
    thumbChanged = true;
    if (thumbTimer) clearTimeout(thumbTimer);
    thumbTimer = setTimeout(() => { thumbTimer = null; if (alive) autoThumb(); }, THUMB_IDLE_MS);
  }
  function autoThumb() {
    if (thumbTimer) { clearTimeout(thumbTimer); thumbTimer = null; }
    if (!loaded || !sync) return;
    if (!shouldDrawThumb({ changed: thumbChanged, role, phone, version: sync.version, thumbVersion,
      pending: store.busy() })) return;
    let out = null;
    try {
      out = thumbImage([...store.all()], t);
    } catch {
      out = null;
    }
    if (!out) return;
    thumbChanged = false;
    onDrawn(boardId); // so the list does not draw it again (issue #175)
    // The Board version this browser has; changes still on their way are in
    // the picture too, so the label may be lower than what it shows, never higher.
    api.saveThumbnail(boardId, sync.version, out.image).then((reply) => {
      if (!reply) return;
      thumbVersion = reply.thumb_version;
      if (reply.saved) onThumb(boardId, reply.thumb_version, out.url, out.width);
    }).catch(() => {});
  }

  // On a phone nobody edits, whatever their role (whiteboard-frontend.md, section 16).
  const canEdit = () => !phone && (role === 'editor' || role === 'owner' || role === 'admin' || role === 'host');
  // While a voting round runs the board is read-only for everyone (#169): the
  // last vote object seen, and the pure gate (votemode.js). Every change made
  // here asks canChange(); canEdit() is only the role.
  let liveVote = null;
  const readOnlyNow = () => boardReadOnly(liveVote);
  const canChange = () => canEdit() && !readOnlyNow();
  // The grace send: the open edit and unsent changes go once, when a round is
  // first seen; then nothing until it ends.
  const grace = makeGraceSend();

  // Text layout, measured with the canvas's own font.
  const measureCtx = document.createElement('canvas').getContext('2d');
  const layout = makeLayoutCache((font) => (s) => { measureCtx.font = font; return measureCtx.measureText(s).width; });
  const authorLabel = (el) => (el.author_via === 'pana' ? el.author_pana || t('who.pana', { name: el.author_name || t('who.someone') }) : el.author_name);
  const nameTag = (p) => (p.via === 'pana' ? p.pana_name || t('who.pana', { name: p.name || t('who.someone') }) : (p.name || t('who.someone')));

  const title = h('div', { className: 'board-title' });
  const boardTimer = makeBoardTimer({ api, boardId, t, refresh: () => sync?.hint() });
  cleanups.push(() => boardTimer.destroy());
  const topEnd = h('div', { className: 'board-top__end' });
  const notices = h('div', { className: 'board-notices' });
  const area = h('div', { className: 'board-area', tabindex: '0', 'aria-label': t('board.canvas') });
  const loading = h('div', { className: 'board-loading' }, spinner(t('common.loading')));
  const bottom = h('div', { className: 'board-bottom' });
  const root = h('div', { className: phone ? 'board board--phone' : 'board' },
    h('div', { className: 'board-top' }, title, topEnd),
    notices, area, loading, bottom);
  view.replaceChildren(root);

  // The element being edited, with the text in its editor: the canvas grows a
  // shape or a text box as you type, before the text is sent.
  // A Pana's batch not yet revealed: id -> board time it appears (planReveal).
  const revealing = new Map();
  const live = (el) => {
    if (el && revealing.size && revealing.has(el.id) && performance.now() < revealing.get(el.id)) return null;
    return edited(el);
  };
  // The element with the text typed in its open editor, if any.
  const edited = (el) => {
    if (!el || !editor || el.id !== editor.id) return el;
    if (el.type === 'table') return cellEdit ? { ...el, cells: mergeCells(el, { [cellEdit]: editor.text() }) } : el;
    return el.type === 'arrow' ? { ...el, label: editor.text() } : { ...el, text: editor.text() };
  };
  const liveStore = { get: (id) => live(store.get(id)) };
  // The spatial index, placed as stored: an Element still waiting for its turn
  // in a reveal is placed, only not drawn (issue #178, part A).
  const placing = makePlacing({ grid, get: store.get, edited, shown: live,
    editing: (id) => !!editor && editor.id === id, layout, tokens: () => tokens });
  const { attached } = placing;
  const skip = new Set();
  let clearance = null; // set just below, once the canvas is there
  const canvas = makeView(area, {
    label: t('board.canvas'),
    drawScene: (ctx, cam, w, hh) => {
      skip.clear();
      // Dragged elements are drawn on the overlay; dragged arrows stay here,
      // where arrowGeo moves their free ends with the drag.
      // An Alt-drag leaves the originals where they are (drawCopyGhost).
      if (state.drag && !state.drag.copy) for (const id of state.drag.ids) if (store.get(id)?.type !== 'arrow') skip.add(id);
      if (state.resize) skip.add(state.resize.el.id);
      drawScene(ctx, cam, w, hh, tokens, {
        visible: placing.visible,
        skip, editing: editor && editor.id, editCell: cellEdit, layout, authorLabel, arrowGeo: (el) => arrowGeo(el),
        renaming: naming && naming.id, sectionPlaceholder: t('section.untitled'),
      });
    },
    drawOverlay: (ctx, cam, w, hh) => clearance?.update(drawOverlay(ctx, cam, w, hh, tokens, {
      store: liveStore, selection, held, drag: state.drag, box: state.box, hover: state.hover,
      resize: state.resize, create: createBox(), editing: !!editor,
      showPlus: canChange() && !editor && toolbar.tool() !== 'arrow', canEdit: canChange(),
      plusSide: state.plusSide, plusOn: !!state.plus,
      arrowGeo: (el) => arrowGeo(el), draft: state.arrow && state.arrow.isNew && !(state.arrow.fromPlus && !state.arrow.hover) ? state.arrow.el : null, dots: dots(),
      unsaved: status === 'ok' ? null : store.unsavedIds(), retryingLabel: t('sync.retrying'),
      glow, now: performance.now(), reducedMotion: reducedMotion(), layout, authorLabel, nameTag, table: tableUi(),
      votes: voteMarks(), voteBox: (id) => voteBox(id),
      focus: focusId ? focusBox(focusId) : null,
    }), drawGhost(ctx, cam), drawPlusGhost(ctx, cam), drawPlusTarget(ctx, cam), drawCopyGhost(ctx, cam)),
  });
  cleanups.push(() => canvas.destroy());
  // Toasts above the bottom bar, header controls off the handles (issue #41).
  clearance = makeClearance({ root, bottom, surface: canvas.overlay });
  cleanups.push(() => clearance.destroy());
  cleanups.push(watchTheme(() => { tokens = readTokens(); layout.clear(); canvas.markScene(); canvas.markOverlay(); }));
  // Text is measured in Inter, but the canvas may only fetch it on first use:
  // until then the browser measures in the fallback font, which is narrower, so
  // text ran past its box and its frame (issue #43). Lay out again once it loads.
  if (document.fonts) {
    const relayout = () => { layout.clear(); canvas.markScene(); canvas.markOverlay(); };
    Promise.all([document.fonts.load(`16px ${tokens.font}`), document.fonts.load(`700 16px ${tokens.font}`)]).then(relayout, () => {});
    document.fonts.addEventListener('loadingdone', relayout);
    cleanups.push(() => document.fonts.removeEventListener('loadingdone', relayout));
  }

  // The table tool's Popover (rows and columns), on its toolbar button.
  let picker = null;
  const decorate = (id, button) => {
    if (id !== 'table') return;
    picker?.remove();
    picker = attachTablePicker(button, t);
  };
  cleanups.push(() => picker?.remove());
  let toolbar = makeToolbar({ t, role: 'viewer', onTool, decorate });
  toolbar.setDisabled(true);
  // Voting mode's pointer (#169): a heart over what I can vote on, "take back"
  // over one of my hearts, the normal arrow everywhere else.
  let votePointer = null;
  const hand = attachHand(canvas, area, { tool: () => toolbar.tool(), cursorOverride: () => votePointer });
  cleanups.push(() => hand.destroy());

  // ---- voting (whiteboard-frontend.md, section 10, "Voting mode") ----

  // In voting mode the hand tool is on, so a drag on empty board still pans,
  // and a click on an element votes. My selection is cleared: I hold nothing.
  const voting = makeVoting({
    t, api, boardId, canEdit, readOnly: phone,
    textOf: (id) => { const el = store.get(id); return el ? plainText([el]) : ''; },
    // Before the gate closes: the first sight of a running round sends what
    // was typed before it (the open edit, unsent changes) in one sync.
    onRound: (v) => {
      if (grace.see(v) && !phone) {
        closeEditor(true);
        naming?.close(true);
        sync?.kick();
      }
      const was = readOnlyNow();
      liveVote = v;
      if (was !== readOnlyNow()) renderReadOnly();
    },
    onMode: (on) => {
      if (on) {
        closeEditor(true);
        setSelection(new Set());
        toolbar.setTool('hand');
      } else if (toolbar.tool() === 'hand' && canEdit()) {
        toolbar.setTool('select');
      }
      votePointer = on ? 'default' : null;
      if (!on) { voteTip.hide(); onMyHeart = false; heartTip?.hide(); }
      hand.update();
      area.classList.toggle('board-area--voting', on);
      if (on) startVoteTip();
    },
    onChange: () => { renderVoting(); canvas.markOverlay(); },
    // A timed round reached 0:00: pull soon, so its totals show.
    onTimeUp: () => sync?.hint(),
    // The results dialog (#214): opened when a round I saw running ends, by
    // "Results" in the bar, and on its "Past votes" tab from "Start a vote".
    onEnded: () => showResults('this'),
    onResults: ({ tab }) => showResults(tab),
  });
  cleanups.push(() => voting.destroy());
  let resultsPanel = null;
  function showResults(tab) {
    resultsPanel?.close();
    const v = voting.state();
    resultsPanel = openResults({
      t, api, boardId, tab, canEdit: () => canEdit() && !phone,
      vote: v && v.ended ? v : null,
      textOf: (id) => { const el = store.get(id); return el ? plainText([el]) : ''; },
      running: () => voting.running(),
      onShown: (next) => voting.set(next),
      onClear: () => voting.clear(),
    });
  }
  cleanups.push(() => resultsPanel?.close());

  // The box the focus ring goes round, in board units: an element's drawn box,
  // or an arrow's route box.
  function focusBox(id) {
    const el = store.get(id);
    if (!el) return null;
    return el.type === 'arrow' ? arrowGeo(el)?.box || null : elementBox(id);
  }

  // My hearts pop in and drop out (#213): the motion sees my counts at each
  // overlay frame, and asks for the next frame while a heart still moves. The
  // view clears its frame before it draws, so markOverlay here asks for the
  // very next frame, not the one after.
  const heartMotion = makeHeartMotion();
  function voteMarks() {
    const v = voting.draw();
    const now = performance.now();
    heartMotion.see(v && v.mine, now, reducedMotion());
    if (heartMotion.busy()) canvas.markOverlay();
    return v && v.mine ? { ...v, motion: heartMotion, now } : v;
  }

  // An element's box on screen, for its hearts and its total.
  function voteBox(id) {
    const b = elementBox(id);
    if (!b) return null;
    const [x, y] = toScreen(canvas.camera, b.x, b.y);
    return { x, y, w: b.w * canvas.camera.zoom, h: b.h * canvas.camera.zoom };
  }

  // What a click at screen point (sx, sy) does in voting mode: on one of my
  // hearts it takes that vote back; on an element it adds one (voteTarget has
  // the rules). Answers null when it hit nothing, so the press pans.
  function voteAt(sx, sy) {
    const v = voting.state();
    const [bx, by] = toBoard(canvas.camera, sx, sy);
    const el = hitTest(store, grid, bx, by, 0, nearArrow, arrowReach());
    const under = el ? { id: el.id, type: el.type, box: VOTABLE.has(el.type) ? voteBox(el.id) : null } : null;
    const hit = voteTarget(v && v.mine, voteBox, under, sx, sy, v && v.left);
    if (!hit) return null;
    return { el: hit.delta > 0 ? el : store.get(hit.id), delta: hit.delta };
  }

  let votePress = null;
  area.addEventListener('pointerdown', (e) => {
    votePress = null;
    if (!voting.mode() || e.button !== 0 || e.target !== canvas.overlay || hand.isSpace()) return;
    const r = canvas.overlay.getBoundingClientRect();
    const hit = voteAt(e.clientX - r.left, e.clientY - r.top);
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    area.focus({ preventScroll: true });
    votePress = { id: e.pointerId, x: e.clientX, y: e.clientY, hit };
  }, true);
  area.addEventListener('pointerup', (e) => {
    const p = votePress;
    votePress = null;
    if (!p || e.pointerId !== p.id) return;
    e.stopPropagation();
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 4) voting.cast(p.hit.el, p.hit.delta);
  }, true);

  // The pointer and the "Click to take back" Tooltip in voting mode (#169).
  const heartAnchor = h('span', { className: 'board-link-anchor', 'aria-hidden': 'true' });
  canvas.domLayer.append(heartAnchor);
  const heartTip = window.PanaTooltip?.attach(heartAnchor, t('vote.take_back'));
  cleanups.push(() => heartTip?.el?.remove());
  let onMyHeart = false;
  area.addEventListener('pointermove', (e) => {
    if (!voting.mode() || e.buttons) return;
    const r = canvas.overlay.getBoundingClientRect();
    const hit = e.target === canvas.overlay ? voteAt(e.clientX - r.left, e.clientY - r.top) : null;
    const mine = !!hit && hit.delta < 0;
    const kind = voteCursor({ vote: voting.state(), onMyHeart: mine, el: hit && hit.delta > 0 ? hit.el : null,
      timeUp: voting.timeLeft() === 0 });
    votePointer = heartCursor(kind, voting.tint());
    hand.update();
    if (mine !== onMyHeart) {
      onMyHeart = mine;
      if (mine) {
        heartAnchor.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top - 8}px)`;
        heartTip?.show();
      } else heartTip?.hide();
    }
  });
  area.addEventListener('pointerleave', () => { if (onMyHeart) { onMyHeart = false; heartTip?.hide(); } });

  // The voting tip, the first time I am in a round, once per browser (#169).
  let voteTip = { hide() {} };
  function startVoteTip() {
    if (phone || (tips && tips.open())) return;
    const shown = showTips({ t, role: role || 'viewer', only: [VOTE_TIP],
      anchor: () => voting.button() });
    voteTip = { hide: () => shown.close() };
  }
  cleanups.push(() => voteTip.hide());

  function onTool(tool) {
    // Nobody leaves voting mode until the round ends (#169): only the hand.
    if (tool !== 'hand' && voting.mode()) { toolbar.setTool('hand'); return; }
    hand.update();
    setGhost(null);
    if (tool !== 'select' && tool !== 'sticky') setSelection(new Set());
  }

  const who = makeWho({ t });
  cleanups.push(() => who.destroy());
  const options = makeOptions({
    t, view: canvas,
    onColor: (c) => { lastColor = c; applySelected((el) => ({ color: c }), 'sticky'); },
    onAuthor: (on) => applySelected((el) => ({ show_author: on, h: heightFor({ ...el, show_author: on }) }), 'sticky'),
    onFill: (f) => { lastFill = f; applySelected(() => ({ fill: f }), 'shape'); },
    onStyle: (style) => { lastStyle = style; applySelected(() => ({ style }), 'arrow'); },
    onSectionColor: (c) => { lastSection = c; applySelected(() => ({ color: c }), 'section'); },
    tablePart: () => state.table.part,
    // The cell being edited counts as the one the style controls act on;
    // otherwise the selected cells. While a cell is edited this bar is hidden.
    tableCell: () => { if (cellEdit) return cellEdit; const r = cellRange(); return r ? rangeKeys(r.el, r.anchor, r.focus) : (state.table.cell || null); },
    onTableSize: (size, scope) => onTableSizeFor(size, scope),
    onCellStyle: (style, scope) => styleTable(scope, () => ({ cell_styles: Object.fromEntries(scope.keys.map((k) => [k, style])) })),
    onMenu,
    boxOf: (el) => grid.boxes.get(el.id) || el, nameBox: (el) => nameBoxOf(el),
  });
  cleanups.push(() => options.destroy());

  // ---- the store, the grid and what is drawn ----

  store.onChange((ids) => {
    for (const id of ids) {
      const el = store.get(id);
      if (el && el.type === 'section') sections.add(id); else sections.delete(id);
      if (!el) { selection.delete(id); layout.forget(id); }
    }
    placing.update(ids);
    if (editor) {
      const el = store.get(editor.id);
      if (!el) closeEditor(false); else editor.update(el);
    }
    if (naming) {
      const el = store.get(naming.id);
      if (!el || el.locked) naming.close(false); else naming.update(el);
    }
    canvas.markScene();
    canvas.markOverlay();
    refreshOptions();
    renderUndo();
    mirror.update();
    renderEmpty();
  });

  // ---- arrows ----

  // The box element `id` is drawn in, or null (arrows have none). Unless
  // `still`, an element being dragged or resized is where it is shown.
  function elementBox(id, still = false) {
    if (still) return placing.elementBox(id);
    let el = store.get(id);
    if (!el || el.type === 'arrow') return null;
    el = state.resize && state.resize.el.id === id ? state.resize.el : live(el);
    if (!el) return null; // still waiting for its turn in a reveal
    const b = drawnBox(el, layout, tokens);
    const d = state.drag;
    return d && !d.copy && d.ids.has(id) ? { ...b, x: b.x + d.dx, y: b.y + d.dy } : b;
  }

  // An arrow's route, label and box (draw/arrow.js), as it is shown now: with
  // the end being dragged, its free ends moved with a drag, its label being
  // typed. With `still`, as stored (the grid uses that).
  function arrowGeo(el, still = false) {
    if (still) return placing.arrowGeo(el, { editing: !!editor && editor.id === el.id });
    let a = live(el);
    if (!a) return null; // still waiting for its turn in a reveal
    if (state.arrow && !state.arrow.isNew && state.arrow.el.id === el.id) a = live(state.arrow.el);
    else if (state.drag && !state.drag.copy && state.drag.ids.has(el.id)) {
      a = { ...a, ...movedArrow(a, state.drag.dx, state.drag.dy, false, state.drag.ends.get(el.id)) };
    }
    return arrowGeometry(a, (id) => elementBox(id), layout, tokens, { editing: !!editor && editor.id === el.id });
  }

  // How far from its line an arrow is hit, in board units.
  const arrowReach = () => HANDLE_PX / canvas.camera.zoom;

  // Whether board point (bx, by) is on an arrow: near its line, or on its label.
  function nearArrow(el, bx, by, tol) {
    const geo = arrowGeo(el);
    if (!geo) return false;
    const l = geo.label && geo.label.box;
    if (l && bx >= l.x && bx <= l.x + l.w && by >= l.y && by <= l.y + l.h) return true;
    return distToRoute(geo.points, bx, by) <= Math.max(tol, arrowReach());
  }

  // The end an arrow gets at board point (bx, by): the top element there (or
  // within ATTACH_PX of it) that it may attach to, on the side of the dot
  // within DOT_SNAP_PX, else a free point.
  function endAt(bx, by, otherId) {
    const tol = ATTACH_PX / canvas.camera.zoom;
    const ids = grid.query({ x: bx - tol, y: by - tol, w: 2 * tol, h: 2 * tol });
    const els = [...ids].map((id) => store.get(id)).filter((el) => el && el.type !== 'arrow').sort(byZ).reverse();
    for (const el of els) {
      // A section takes an arrow near its border only, so arrows can be drawn inside it.
      if (el.type === 'section' && !onBorder(el, bx, by, tol)) continue;
      const b = elementBox(el.id, true);
      if (b && bx >= b.x - tol && bx <= b.x + b.w + tol && by >= b.y - tol && by <= b.y + b.h + tol) {
        return arrowEndAt(el, b, bx, by, otherId, DOT_SNAP_PX / canvas.camera.zoom);
      }
    }
    return arrowEndAt(null, null, bx, by);
  }

  // The anchor dots to show: on the element an arrow end is over, or, with
  // the arrow tool, on the element under the pointer.
  function dots() {
    const id = state.arrow ? state.arrow.hover : (toolbar.tool() === 'arrow' && canChange() ? state.hover : null);
    const box = id && elementBox(id, true);
    return box ? { box, anchor: state.arrow ? state.arrow.anchor : null } : null;
  }

  // A new arrow, or a moved end, let go: create it (and go back to Select), or
  // send its ends.
  function finishArrow(el, isNew) {
    const geo = arrowGeo(el, true);
    const box = geo ? boxFields(geo.box) : {};
    if (isNew) {
      toolbar.setTool('select');
      onTool('select');
      apply([{ op: 'create', el: { ...el, ...box } }]);
      setSelection(new Set([el.id]));
      draftId = newId();
      return;
    }
    const fields = { ...box };
    for (const end of ['from', 'to']) {
      for (const k of [`${end}_id`, `${end}_anchor`, `${end}_point`]) fields[k] = el[k];
    }
    apply([{ op: 'set', id: el.id, fields }]);
  }

  // Where each end of an arrow is drawn now, rounded.
  function endPoint(a, end) {
    const geo = arrowGeo(a, true);
    if (!geo) return null;
    const p = end === 'from' ? geo.points[0] : geo.points[geo.points.length - 1];
    return [Math.round(p[0]), Math.round(p[1])];
  }

  // The fields an element moved by (dx, dy) sends: an arrow moves its free ends,
  // or only the ends in `only` (those inside a moved section).
  function moved(el, dx, dy, round, only = null) {
    if (el.type === 'arrow') return movedArrow(el, dx, dy, round, only);
    return round ? { x: Math.round(el.x + dx), y: Math.round(el.y + dy) } : { x: el.x + dx, y: el.y + dy };
  }

  // The label's frame while its editor is open: centred on the route, with room
  // to grow by half a letter on each side as you type.
  function labelFrame(id) {
    const el = store.get(id);
    const geo = el && arrowGeo(el);
    if (!geo || !geo.label) return null;
    const f = geo.label.frame;
    return { ...f, x: f.x - LABEL_FONT / 2, w: f.w + LABEL_FONT };
  }

  function heightFor(el) {
    return stickyHeight(stickyLines(el, layout, tokens).length, el.show_author);
  }

  // The size fields an element's text asks for: a sticky's height, a shape's
  // height when its text no longer fits, a text box's width and height.
  function fitFields(el) {
    if (el.type === 'sticky') return { h: heightFor(el) };
    if (isShape(el)) return { h: shapeHeight(el, layout, tokens) };
    if (el.type === 'text') return textBoxSize(el, laidOut(el, layout, tokens).laid);
    if (el.type === 'table') return tableSize(el, layout, tokens);
    return {};
  }

  // ---- tables ----

  // The handles of the one selected table, for the overlay.
  function tableUi() {
    if (selection.size !== 1) return null;
    const el = live(store.get([...selection][0]));
    if (!el || el.type !== 'table') return null;
    const shown = state.resize && state.resize.el.id === el.id ? state.resize.el : el;
    return {
      geo: tableGeometry(shown, layout, tokens), part: state.table.part, hover: state.table.hover,
      editCell: editor && editor.id === el.id ? cellEdit : null,
      range: !editor && state.table.cell && state.table.picked ? rangeBounds(shown, state.table.cell, state.table.focus || state.table.cell) : null,
      handles: canChange() && !el.locked && toolbar.tool() === 'select',
    };
  }

  // The text frame of a table cell, as the table is shown now.
  function cellFrameOf(el, key) {
    const cell = tableGeometry(live(el), layout, tokens).cell(key);
    return cell ? cell.frame : cellFrame(el.x, el.y, el.w, el.h, tokens.font);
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
    if (c.tool === 'section') return sectionBox(c.x0, c.y0, c.x1, c.y1);
    if (c.tool === 'text') return { x: Math.min(c.x0, c.x1), y: Math.min(c.y0, c.y1), w: Math.abs(c.x1 - c.x0), h: Math.abs(c.y1 - c.y0) };
    return { ...shapeBox(c.x0, c.y0, c.x1, c.y1, c.square), type: c.tool };
  }

  // Where an element's text goes while its editor is open, given the height
  // the text takes there.
  function frameFor(el, textH) {
    if (el.type === 'table') return cellFrameOf(store.get(el.id) || el, cellEdit);
    if (el.type === 'arrow') return labelFrame(el.id) || textFrame({ ...el, type: 'text', size: 'small', fixed_width: false }, tokens.font);
    if (isShape(el)) return textFrame(el, tokens.font, Math.max(el.h, shapeNeed(el.type, textH)));
    return textFrame(el, tokens.font);
  }

  function inkFor(el) {
    if (el.type === 'table' && cellEdit) return cellInk(el.cell_styles?.[cellEdit], tokens);
    if (el.type === 'sticky') return tokens.onTints[el.color] || tokens.text;
    if (isShape(el)) return shapeInk(el, tokens);
    return tokens.text;
  }

  // An element resized from handle `key` by (dx, dy): what the overlay shows
  // and what is sent on release. A shape never gets shorter than its text; a
  // text box changes width only, and its height follows its lines.
  function resized(el, key, box, dx, dy, keep, centre = false) {
    if (el.type === 'text') {
      const size = TEXT_SIZES[el.size] || TEXT_SIZES.medium;
      const b = resizeBox(box, key, dx, 0, size, false);
      const next = { ...el, x: b.x, w: b.w, fixed_width: true };
      return { ...next, ...textBoxSize(next, laidOut(next, layout, tokens).laid) };
    }
    // Alt grows a shape or a section from its centre (issue #178).
    if (el.type === 'section') return { ...el, ...resizeBox(box, key, dx, dy, SECTION_MIN, keep, centre) };
    const b = resizeBox(box, key, dx, dy, SHAPE_MIN, keep, centre);
    const next = { ...el, ...b };
    return { ...next, h: shapeHeight(next, layout, tokens) };
  }

  // Every change made here goes through history.js, which records it for undo.
  // `opts.group` joins changes into one step (typing in one editor).
  function apply(changes, opts) {
    if (!canChange() || !changes.length) return null;
    return history.apply(changes, opts);
  }

  function applySelected(fieldsOf, kind) {
    const fits = (el) => (kind === 'shape' ? isShape(el) : el.type === kind);
    const changes = [...selection].map((id) => store.get(id)).filter((el) => el && !el.locked && fits(el))
      .map((el) => ({ op: 'set', id: el.id, fields: fieldsOf(el) }));
    apply(changes);
  }

  // A table style change (Juan's FigJam review, 10 Dec 2026): the fields from
  // fieldsOf(el), then the table's new size, since text size changes row heights.
  // Text size for the whole table or for the cells in `scope`.
  function onTableSizeFor(size, scope) {
    styleTable(scope, (el) => (scope.kind === 'table'
      ? { font_size: size === TABLE_FONT ? null : size, cell_styles: clearKey(el, scope.keys, 'size') }
      : { cell_styles: Object.fromEntries(scope.keys.map((k) => [k, { size: size === (el.font_size || TABLE_FONT) ? null : size }])) }));
  }

  function styleTable(scope, fieldsOf) {
    if (selection.size !== 1) return;
    const el = store.get([...selection][0]);
    if (!el || el.type !== 'table' || el.locked) return;
    const fields = fieldsOf(el);
    if (fields.cell_styles && !Object.keys(fields.cell_styles).length) delete fields.cell_styles;
    const next = { ...el, ...fields };
    if (fields.cell_styles) next.cell_styles = mergeCellStyles(el, fields.cell_styles);
    if (fields.font_size === null) delete next.font_size;
    apply([{ op: 'set', id: el.id, fields: { ...fields, ...tableSize(next, layout, tokens) } }]);
  }

  // cell_styles that drop key `k` from the cells in `keys` that have it.
  function clearKey(el, keys, k) {
    return Object.fromEntries(keys.filter((key) => el.cell_styles?.[key]?.[k] !== undefined).map((key) => [key, { [k]: null }]));
  }

  function setSelection(next, live = false) {
    // In voting mode I select and hold nothing (a right-click or Ctrl+A included).
    let ids = voting.mode() ? [] : [...next].filter((id) => store.has(id) && !held.has(id));
    if (!live && ids.length > MAX_SELECT) {
      ids = ids.slice(0, MAX_SELECT);
      toast(t('select.capped', { n: MAX_SELECT }));
    }
    const changed = ids.length !== selection.size || ids.some((id) => !selection.has(id));
    selection = new Set(ids);
    if (changed) {
      state.table.part = null;
      state.table.cell = null;
      state.table.focus = null;
      state.table.picked = false;
      state.table.hover = null;
      if (editor && !selection.has(editor.id)) closeEditor(true);
      if (naming && !selection.has(naming.id)) naming.close(true);
      canvas.markOverlay();
      refreshOptions();
      if (!live) sync?.presenceChanged();
    }
  }

  function refreshOptions() {
    const show = canChange() && !editor && !naming && !state.drag && !state.box && !state.resize && !state.arrow && selection.size > 0;
    options.show(show ? [...selection].map((id) => store.get(id)).filter(Boolean) : []);
  }

  function holding() {
    if (!canChange()) return [];
    const ids = new Set(selection);
    if (editor) ids.add(editor.id);
    if (naming) ids.add(naming.id);
    return [...ids].slice(0, MAX_HOLDING);
  }

  // ---- editing text ----

  function edit(id) {
    const el = store.get(id);
    if (el && el.type === 'table') {
      const part = state.table.part;
      const key = part ? (part.kind === 'row' ? cellKey(part.id, el.col_ids[0]) : cellKey(el.row_ids[0], part.id)) : firstCell(el);
      editCell(id, key);
      return;
    }
    if (!el || !(hasText(el) || el.type === 'arrow') || !canChange() || held.has(id) || el.locked) return;
    if (editor) closeEditor(true);
    setSelection(new Set([id]));
    const isArrow = el.type === 'arrow';
    const group = `edit:${++editSession}`;
    const labels = { sticky: 'editor.label', text: 'editor.text', arrow: 'editor.arrow' };
    editor = openEditor({
      view: canvas, el: isArrow ? { ...el, text: el.label } : el, t, label: t(labels[el.type] || 'editor.shape'), frameFor, inkFor,
      boxFor: (cur, text) => {
        if (!isArrow) return drawnBox({ ...cur, text }, layout, tokens);
        const geo = store.get(id) && arrowGeo(store.get(id));
        return geo && geo.label ? geo.label.box : { x: cur.x, y: cur.y, w: 1, h: 1 };
      },
      onInput: () => { canvas.markScene(); canvas.markOverlay(); },
      onText: (text) => {
        const cur = store.get(id);
        if (!cur) return;
        if (isArrow) { apply([{ op: 'set', id, fields: { label: text } }], { group }); return; }
        apply([{ op: 'set', id, fields: { text, ...changedFit({ ...cur, text }) } }], { group });
      },
      onClose: (saved, text) => {
        editor = null;
        const cur = store.get(id);
        // A text box left empty goes away, and leaves nothing to undo.
        if (cur && cur.type === 'text' && !textOf(cur.text).trim() && !textOf(text).trim() && canChange()) {
          history.forget(new Set([id]));
          store.apply([{ op: 'delete', id }]);
          sync?.kick();
          noteChange();
          setSelection(new Set());
        }
        canvas.markScene();
        canvas.markOverlay();
        refreshOptions();
        sync?.presenceChanged();
        area.focus({ preventScroll: true });
      },
      onQuickAdd: el.type === 'sticky' ? () => { const cur = store.get(id); if (cur) quickAdd(cur, 'right'); } : null,
      // Text size in the formatting bar, for a text box only (spec #178, part C):
      // the whole box, one change and one undo step, as from the options bar.
      onSize: el.type === 'text' ? (size) => {
        const cur = store.get(id);
        if (cur && !cur.locked && cur.size !== size) apply([{ op: 'set', id, fields: { size, ...fitFields({ ...cur, size }) } }]);
      } : null,
      // One Escape in a sticky ends the typing and leaves the sticky tool too
      // (issue #45): the sticky stays selected.
      onEscape: () => {
        const next = toolAfterEscape(toolbar.tool(), el.type);
        if (next !== toolbar.tool()) { toolbar.setTool(next); onTool(next); }
      },
    });
    canvas.markScene();
    refreshOptions();
    sync?.presenceChanged();
  }

  function closeEditor(save) {
    if (editor) editor.close(save);
  }

  // Opens the editor on one cell of a table. Tab goes to the next cell (past
  // the last one it adds a row), Shift plus Tab to the one before. Holding the
  // table is what the selection does; the editor covers only the cell.
  const cellPops = popupBag();
  cleanups.push(() => cellPops.clear());
  function editCell(id, key) {
    const el = store.get(id);
    if (!el || el.type !== 'table' || !canChange() || held.has(id) || el.locked) return;
    if (!tableGeometry(el, layout, tokens).cell(key)) return;
    if (editor) closeEditor(true);
    setSelection(new Set([id]));
    state.table.part = null;
    cellEdit = key;
    state.table.cell = key;
    state.table.picked = false;
    const group = `edit:${++editSession}`;
    editor = openEditor({
      view: canvas, el: { ...el, text: el.cells[key] || plain('') }, t, label: t('editor.cell'), frameFor, inkFor,
      tabIndents: false,
      // While typing in a cell the options bar is hidden, so the cell's text
      // size lives in the formatting bar (the one size control, as for text).
      sizeKind: 'tsize', sizeOf: (e) => String(cellSize(store.get(id) || e, key)),
      onSize: (v) => { const cur = store.get(id); if (cur && !cur.locked) onTableSizeFor(Number(v), { kind: 'cell', keys: [key] }); },
      // Fill and text colour too, so this is the one bar while a cell is edited.
      tools: () => { cellPops.clear(); const cur = store.get(id) || el; return cur.locked ? [] : cellPicks({ t, popups: cellPops, el: cur, keys: [key],
        onCellStyle: (style, scope) => styleTable(scope, () => ({ cell_styles: Object.fromEntries(scope.keys.map((k) => [k, style])) })) }); },
      boxFor: () => {
        // Above the table's column handles and their pluses, over the cell's column.
        const g = tableGeometry(live(store.get(id) || el), layout, tokens);
        const cell = g.cell(key);
        if (!cell) return { x: el.x, y: el.y, w: el.w, h: el.h };
        const top = g.y - (STRIP_GAP_PX + STRIP_PX + 2 * TABLE_PLUS_R) / canvas.camera.zoom;
        return { x: cell.col.x, y: top, w: cell.col.w, h: cell.row.y + cell.row.h - top };
      },
      onInput: () => { canvas.markScene(); canvas.markOverlay(); },
      onText: (text) => {
        const cur = store.get(id);
        if (!cur) return;
        const value = textOf(text) === '' && !text.marks.length ? null : text;
        const next = { ...cur, cells: mergeCells(cur, { [key]: value }) };
        apply([{ op: 'set', id, fields: { cells: { [key]: value }, ...changedFit(next) } }], { group });
      },
      onClose: () => {
        editor = null;
        state.table.cell = cellEdit; // the style controls act on it next
        state.table.focus = cellEdit;
        cellEdit = null;
        canvas.markScene();
        canvas.markOverlay();
        refreshOptions();
        sync?.presenceChanged();
        area.focus({ preventScroll: true });
      },
      onTab: (back) => {
        const cur = store.get(id);
        if (!cur) return;
        let next = nextCell(cur, key, back);
        if (!next && !back) {
          // Past the last cell: a new row, and its first cell.
          const change = insertChange(cur, 'row', cur.row_ids[cur.row_ids.length - 1]);
          const grown = tableAction(cur, change);
          if (grown === cur) return;
          apply([change, { op: 'set', id, fields: tableSize(grown, layout, tokens) }]);
          next = cellKey(change.target, cur.col_ids[0]);
        }
        if (next) editCell(id, next);
      },
    });
    canvas.markScene();
    canvas.markOverlay();
    refreshOptions();
    sync?.presenceChanged();
  }

  // ---- selected cells (a range in the one selected table) ----

  // {el, anchor, focus} of the selected cells, or null.
  function cellRange() {
    if (selection.size !== 1 || !state.table.cell) return null;
    const el = store.get([...selection][0]);
    if (!el || el.type !== 'table' || !cellIndex(el, state.table.cell)) return null;
    const focus = state.table.focus && cellIndex(el, state.table.focus) ? state.table.focus : state.table.cell;
    return { el, anchor: state.table.cell, focus };
  }
  // The selected cells when the person picked them (a click on a cell, a sweep
  // or a key), or null. The cell left after closing the editor only aims the
  // style controls: keys, copy and paste go to the table, as before.
  function pickedRange() {
    return state.table.picked ? cellRange() : null;
  }
  // The range the cells can be changed in now, or null.
  function cellRangeToChange() {
    const r = pickedRange();
    return r && canChange() && !r.el.locked && !held.has(r.el.id) ? r : null;
  }

  function selectCells(anchor, focus = anchor) {
    if (state.table.cell === anchor && state.table.focus === focus && state.table.picked && !state.table.part) return;
    state.table.part = null;
    state.table.picked = true;
    state.table.cell = anchor;
    state.table.focus = focus;
    canvas.markOverlay();
    refreshOptions();
  }

  // The cells in `cells` ({key: string, '' clears}) set in one change, with
  // the table's new size; `pre` are table changes that come first.
  function setCells(el, cells, pre = []) {
    const given = Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, v === '' ? null : plain(v)]));
    const next = { ...el, cells: mergeCells(el, given) };
    apply([...pre, { op: 'set', id: el.id, fields: { cells: given, ...tableSize(next, layout, tokens) } }]);
  }

  function clearCells() {
    const r = cellRangeToChange();
    if (!r) return;
    const keys = rangeKeys(r.el, r.anchor, r.focus).filter((k) => r.el.cells?.[k]);
    if (keys.length) setCells(r.el, Object.fromEntries(keys.map((k) => [k, ''])));
  }

  function copyCells() {
    const r = pickedRange();
    if (!r) return null;
    cellClip = rangeTsv(r.el, r.anchor, r.focus);
    toast(t('clip.copied'));
    return cellClip;
  }

  function pasteCells(text) {
    const r = cellRangeToChange();
    if (!r) return;
    const plan = pastePlan(r.el, r.anchor, r.focus, parseTsv(text));
    if (!plan) return;
    setCells(plan.el, plan.cells, plan.changes);
    selectCells(plan.anchor, plan.focus);
  }

  // Keys on selected cells, as in a spreadsheet: arrows and Tab move (Shift
  // plus an arrow grows the range), Enter or F2 edits, Delete clears, Escape
  // goes back to the table, and a typed character starts editing with it.
  function cellKeys(e) {
    const r = editor ? null : pickedRange();
    if (!r) return false;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'x') {
      const text = copyCells();
      if (text !== null) navigator.clipboard?.writeText(text).catch(() => {});
      clearCells();
      return true;
    }
    if (mod || e.altKey) return false;
    const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[e.key]) {
      const [dr, dc] = moves[e.key];
      if (e.shiftKey) selectCells(r.anchor, stepCell(r.el, r.focus, dr, dc));
      else { const k = stepCell(r.el, r.anchor, dr, dc); selectCells(k, k); }
      return true;
    }
    if (e.key === 'Tab') { const k = nextCell(r.el, r.anchor, e.shiftKey) || r.anchor; selectCells(k, k); return true; }
    if (e.key === 'Escape') { state.table.cell = null; state.table.focus = null; state.table.picked = false; canvas.markOverlay(); refreshOptions(); return true; }
    if (!cellRangeToChange()) return false;
    if (e.key === 'Delete' || e.key === 'Backspace') { clearCells(); return true; }
    if (e.key === 'Enter' || e.key === 'F2') { editCell(r.el.id, r.anchor); return true; }
    if (e.key.length === 1 && e.key !== ' ') { // Space stays the hand
      // The editor takes the character, so it is one undo step with what follows.
      editCell(r.el.id, r.anchor);
      editor?.typeOver?.(e.key);
      return true;
    }
    return false;
  }

  function create(el) {
    apply([{ op: 'create', el }]);
    setSelection(new Set([el.id]));
    edit(el.id);
  }

  // Quick-add (tools/quickadd.js): a new element beside `el` on `side`, joined
  // to it by an arrow bound to both. `at` (board point) places it there instead.
  function plusArrowBox(a, n) {
    const ea = elementBox(a.id, true) || a;
    const pts = [[ea.x + ea.w / 2, ea.y + ea.h / 2], [n.x + n.w / 2, n.y + n.h / 2]];
    const x = Math.min(pts[0][0], pts[1][0]); const y = Math.min(pts[0][1], pts[1][1]);
    return boxFields({ x, y, w: Math.abs(pts[0][0] - pts[1][0]), h: Math.abs(pts[0][1] - pts[1][1]) });
  }
  function quickAdd(el, side, at = null) {
    if (!canChange()) return;
    state.plus = null;
    const { el: n, arrow } = quickAddParts(store, el, side, at, lastStyle);
    apply([{ op: 'create', el: n }, { op: 'create', el: { ...arrow, ...plusArrowBox(el, n) } }]);
    setSelection(new Set([n.id]));
    edit(n.id);
  }
  // An arrow from `el`'s side to an existing element `targetId`.
  function quickLink(el, side, targetId) {
    if (!canChange() || !store.get(targetId) || targetId === el.id) return;
    state.plus = null;
    const arrow = newArrow(store, { id: el.id, anchor: side }, { id: targetId, anchor: null }, lastStyle);
    apply([{ op: 'create', el: { ...arrow, ...plusArrowBox(el, store.get(targetId)) } }]);
    setSelection(new Set([arrow.id]));
  }
  function setPlusHover(p) {
    const same = (p && state.plus && p.id === state.plus.id && p.side === state.plus.side) || (!p && !state.plus);
    if (same) return;
    state.plus = p;
    canvas.markOverlay();
  }
  // The side whose plus shows on the hovered element: the one nearest the pointer.
  function setPlusSide(side) {
    if (side === state.plusSide) return;
    state.plusSide = side;
    canvas.markOverlay();
  }
  // What the preview of the hovered plus shows: the element and the arrow a
  // click adds, with the arrow's route (draw/arrow.js) to the new element.
  // Null when there is no preview.
  function plusPreview() {
    if (!state.plus || !canChange() || editor) return null;
    // Dragging from the plus onto an element: the draft arrow shows the link.
    if (state.arrow && (!state.arrow.fromPlus || state.arrow.hover)) return null;
    const src = store.get(state.plus.id);
    if (!src) return null;
    const { el, arrow } = quickAddParts(store, src, state.plus.side, state.plus.at || null, lastStyle);
    const boxOf = (id) => (id === el.id ? drawnBox(el, layout, tokens) : elementBox(id, true));
    return { el, arrow, geo: arrowGeometry(arrow, boxOf, layout, tokens) };
  }
  // The see-through element and arrow a click on the hovered plus would add.
  // The arrow is drawn by the same code as every arrow, so it looks the same.
  function drawPlusGhost(ctx, cam) {
    const p = plusPreview();
    if (!p) return;
    ctx.save();
    ctx.setTransform(ctx.getTransform().scale(cam.zoom, cam.zoom).translate(-cam.x, -cam.y));
    ctx.globalAlpha = 0.45;
    drawElement(ctx, p.el, cam.zoom, tokens, layout, { authorLabel });
    // The arrow a little stronger than the element, so it reads at every zoom.
    ctx.globalAlpha = 0.8;
    if (p.geo) drawElement(ctx, p.arrow, cam.zoom, tokens, layout, { geo: p.geo });
    ctx.restore();
  }
  // An Alt-drag (issue #178): the originals stay in place, and a see-through
  // copy follows the pointer. The copy is what Duplicate will create on release
  // (the same items, pasteChanges), arrows inside the selection included. It
  // is drawn here only: nothing is sent until the release.
  let copyItemsFor = null; // { ids, items }: what the drag copies, read once at its start
  function copyGhost() {
    const d = state.drag;
    if (!d || !d.copy) return null;
    if (!copyItemsFor || copyItemsFor.ids !== d.ids) copyItemsFor = { ids: d.ids, items: copied(d.ids) };
    let n = 0;
    const { changes } = pasteChanges(copyItemsFor.items, { dx: d.dx, dy: d.dy, newId: () => `copy-${n++}` });
    return changes.map((c) => c.el);
  }
  function drawCopyGhost(ctx, cam) {
    const els = copyGhost();
    if (!els) return;
    const byId = new Map(els.map((el) => [el.id, el]));
    const boxOf = (id) => (byId.has(id) ? drawnBox(byId.get(id), layout, tokens) : elementBox(id, true));
    ctx.save();
    ctx.setTransform(ctx.getTransform().scale(cam.zoom, cam.zoom).translate(-cam.x, -cam.y));
    for (const el of [...els].sort(drawOrder)) {
      ctx.globalAlpha = 0.5;
      if (el.type !== 'arrow') { drawElement(ctx, el, cam.zoom, tokens, layout, { authorLabel }); continue; }
      const geo = arrowGeometry(el, boxOf, layout, tokens);
      if (geo) drawElement(ctx, el, cam.zoom, tokens, layout, { geo });
    }
    ctx.restore();
  }

  // While dragging from a plus: an accent outline on the element it would join.
  function drawPlusTarget(ctx, cam) {
    if (!state.arrow || !state.arrow.fromPlus || !state.arrow.hover) return;
    const b = elementBox(state.arrow.hover, true);
    if (!b) return;
    ctx.save();
    ctx.strokeStyle = SELECTION_BLUE; ctx.lineWidth = 2;
    const [x, y] = toScreen(cam, b.x, b.y);
    ctx.strokeRect(x - 3, y - 3, b.w * cam.zoom + 6, b.h * cam.zoom + 6);
    ctx.restore();
  }

  function place(bx, by) {
    if (!canChange()) return;
    toolbar.setTool('select');
    onTool('select');
    create(stickyAt(store, bx, by, { color: lastColor, wide: false }));
  }

  // ---- placement preview ----

  // With a tool that adds an element picked, a see-through copy of what a
  // click would place follows a hovering pointer, centred on it, at the real
  // size and zoom. Only for a pointer that hovers: touch never shows it; the cursor is
  // left alone.
  const GHOST_TOOLS = new Set(['sticky', 'table', 'text', 'section', 'rect', 'ellipse', 'diamond']);
  let ghostAt = null; // board point the pointer hovers, or null

  // The element a click at board point (bx, by) with `tool` would make.
  function ghostElement(tool, bx, by) {
    if (tool === 'sticky') return stickyAt(store, bx, by, { color: lastColor, wide: false });
    if (tool === 'table') return newTable(store, bx, by, picker ? picker.rows() : undefined, picker ? picker.cols() : undefined);
    if (tool === 'text') return textAt(bx, by);
    if (tool === 'section') return newSection(store, sectionBox(bx, by, null, null), lastSection, t('section.untitled'));
    return newShape(store, tool, shapeBox(bx, by, null, null), lastFill);
  }

  function drawGhost(ctx, cam) {
    const tool = toolbar.tool();
    if (!ghostAt || !GHOST_TOOLS.has(tool) || !canChange() || editor || state.create || voting.mode()) return;
    const el = ghostElement(tool, ghostAt[0], ghostAt[1]);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.setTransform(ctx.getTransform().scale(cam.zoom, cam.zoom).translate(-cam.x, -cam.y));
    if (el.type === 'text') {
      // An empty text box draws nothing: show its box and caret instead.
      const b = drawnBox(el, layout, tokens);
      ctx.strokeStyle = tokens.text;
      ctx.lineWidth = 1 / cam.zoom;
      ctx.setLineDash([4 / cam.zoom, 4 / cam.zoom]);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(b.x + b.w / 2, b.y + b.h * 0.2);
      ctx.lineTo(b.x + b.w / 2, b.y + b.h * 0.8);
      ctx.stroke();
    } else {
      drawElement(ctx, el, cam.zoom, tokens, layout, { authorLabel, placeholder: t('section.untitled') });
    }
    ctx.restore();
  }

  function setGhost(p) {
    if (!p && !ghostAt) return;
    ghostAt = p;
    canvas.markOverlay();
  }
  area.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || e.buttons || e.target !== canvas.overlay
      || !GHOST_TOOLS.has(toolbar.tool())) { setGhost(null); return; }
    setGhost(boardPoint(e));
  });
  area.addEventListener('pointerleave', () => setGhost(null));
  area.addEventListener('pointerdown', () => setGhost(null), true);
  cleanups.push(canvas.onCamera(() => setGhost(null)));

  // A text box from a click, centred on board point (bx, by).
  function textAt(bx, by) {
    const el = newTextBox(store, { x: bx, y: by });
    const b = drawnBox(el, layout, tokens);
    return { ...el, x: Math.round(bx - b.w / 2), y: Math.round(by - b.h / 2) };
  }

  // The text and shape tools: a click at (bx, by), or the dragged box `drag`.
  // Then the tool goes back to Select.
  function placeAt(tool, bx, by, drag) {
    if (!canChange()) return;
    toolbar.setTool('select');
    onTool('select');
    if (tool === 'table') {
      picker?.close();
      const el = newTable(store, bx, by, picker ? picker.rows() : undefined, picker ? picker.cols() : undefined);
      apply([{ op: 'create', el }]);
      setSelection(new Set([el.id]));
      editCell(el.id, firstCell(el));
      return;
    }
    if (tool === 'text') {
      const el = drag
        ? newTextBox(store, { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0) })
        : textAt(bx, by);
      create(el);
      return;
    }
    if (tool === 'section') {
      const el = newSection(store, drag ? sectionBox(drag.x0, drag.y0, drag.x1, drag.y1) : sectionBox(bx, by, null, null), lastSection);
      const group = `section:${el.id}`;
      apply([{ op: 'create', el }], { group });
      setSelection(new Set([el.id]));
      renameSection(el.id, group);
      return;
    }
    const box = drag ? shapeBox(drag.x0, drag.y0, drag.x1, drag.y1, drag.square) : shapeBox(bx, by, null, null);
    create(newShape(store, tool, box, lastFill));
  }

  // ---- sections and the lock ----

  // The box of a section's name, in board units at the current zoom.
  function nameBoxOf(el) {
    measureCtx.font = nameFont(tokens);
    return sectionNameBox(el, canvas.camera.zoom, measureCtx.measureText(el.name || t('section.untitled')).width);
  }
  const sectionHits = { list: () => [...sections].map((id) => store.get(id)).filter(Boolean), nameBox: nameBoxOf };

  // The top element at a board point, as everything that clicks sees it.
  function hit(bx, by, tol) {
    return hitTest(store, grid, bx, by, tol, nearArrow, arrowReach(), sectionHits);
  }

  // What a drag or nudge of the selection moves: the selected elements that are
  // not locked and, for each selected section, what is inside its frame now
  // (tools/section.js), unless it is locked or someone else holds it.
  function carried(sel) {
    const picked = [...sel].map((id) => store.get(id)).filter((el) => el && !el.locked);
    const frames = picked.filter((el) => el.type === 'section');
    const near = new Set();
    for (const f of frames) for (const id of grid.query(f)) near.add(id);
    const c = contentsOf(frames, [...near].map((id) => store.get(id)).filter(Boolean),
      (el) => elementBox(el.id, true), (el) => el.locked || held.has(el.id));
    for (const el of picked) { c.ids.add(el.id); c.ends.delete(el.id); }
    return c;
  }

  // What a drag of `ids` may snap to (canvas/snap.js): the drawn boxes of the
  // elements in view (plus a screen of margin), less the moving ones, arrows
  // and what others hold; and the moving union box. Read once per drag.
  // `keepMoving`: an Alt-drag copy, whose originals stay and may be lined up with.
  function snapTargets(ids, keepMoving = false) {
    const cam = canvas.camera;
    const v = viewRect(cam, canvas.width, canvas.height);
    const wide = { x: v.x - v.w, y: v.y - v.h, w: v.w * 3, h: v.h * 3 };
    const mine = [...ids].map((id) => store.get(id)).filter((el) => el && el.type !== 'arrow').map((el) => grid.boxes.get(el.id));
    const box = unionBox(mine);
    if (!box) return null;
    const boxes = [];
    for (const id of grid.query(wide)) {
      if ((ids.has(id) && !keepMoving) || held.has(id)) continue;
      const el = store.get(id);
      const g = grid.boxes.get(id);
      if (el && g && el.type !== 'arrow') boxes.push(g);
    }
    return { box, cands: snapCandidates(boxes, box, SNAP_MAX_CANDIDATES) };
  }

  // Open the name field of a section. `group`: a new section's, so the name
  // typed right away joins its create in one undo step (#218).
  function renameSection(id, group = null) {
    const el = store.get(id);
    if (!el || el.type !== 'section' || !canChange() || held.has(id) || el.locked) return;
    closeEditor(true);
    naming?.close(true);
    setSelection(new Set([id]));
    naming = openSectionName({
      view: canvas, el, t, boxOf: nameBoxOf,
      onDone: (name) => {
        naming = null;
        const cur = store.get(id);
        if (name !== null && cur && !cur.locked) apply([{ op: 'set', id, fields: { name } }], { group });
        canvas.markScene();
        refreshOptions();
        sync?.presenceChanged();
        area.focus({ preventScroll: true });
      },
    });
    canvas.markScene();
    refreshOptions();
    sync?.presenceChanged();
  }

  // "Create section": a frame around the selection, behind it, with its name field open.
  function sectionFromSelection() {
    const boxes = [...selection].map((id) => store.get(id)).filter((el) => el && el.type !== 'section')
      .map((el) => grid.boxes.get(el.id)).filter(Boolean);
    if (!boxes.length) return;
    const el = newSection(store, sectionAround(boxes), lastSection);
    const group = `section:${el.id}`;
    apply([{ op: 'create', el }], { group });
    setSelection(new Set([el.id]));
    renameSection(el.id, group);
  }

  // Lock the selection, or unlock it when all of it is locked already.
  function toggleLock() {
    const els = [...selection].map((id) => store.get(id)).filter(Boolean);
    if (!els.length) return;
    const lock = !els.every((el) => el.locked);
    closeEditor(true);
    naming?.close(true);
    apply(els.filter((el) => el.locked !== lock).map((el) => ({ op: 'set', id: el.id, fields: { locked: lock } })));
  }

  // ---- links ----

  // The link under a board point, if any (not in the text being edited).
  function linkAtPoint(bx, by) {
    const el = hit(bx, by, 0);
    if (!el || (editor && editor.id === el.id)) return null;
    if (el.type === 'arrow') {
      const geo = arrowGeo(el);
      return geo && geo.label ? linkHit(geo.label.frame, geo.label.laid, bx, by) : null;
    }
    if (!hasText(el)) return null;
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
    // A second finger (a pinch) never opens a link.
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    if (e.button !== 0 || e.target !== canvas.overlay || hand.isSpace()) return;
    if (voting.mode()) return; // a click votes; the voting listener above has it
    if (canEdit() && !(e.ctrlKey || e.metaKey)) return;
    const href = linkAtPoint(...boardPoint(e));
    if (!href) return;
    if (!canEdit()) {
      linkPress = { id: e.pointerId, href, x: e.clientX, y: e.clientY, slop: e.pointerType === 'touch' ? 10 : 3 };
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    openLink(href);
  }, true);
  area.addEventListener('pointerup', (e) => {
    const p = linkPress;
    linkPress = null;
    if (p && e.pointerId === p.id && Math.hypot(e.clientX - p.x, e.clientY - p.y) < p.slop) openLink(p.href);
  }, true);

  area.addEventListener('pointermove', (e) => {
    if (e.target !== canvas.overlay || e.buttons || voting.mode()) { area.classList.remove('board-area--link'); return; }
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
    // Arrows attached to what goes keep a free end where it was drawn, in the
    // same call. A locked arrow, or one someone else holds, is left to the server.
    const gone = new Set(ids);
    const arrows = new Set();
    for (const id of ids) for (const a of attached.get(id) || []) arrows.add(a);
    const frees = freeEnds([...arrows].map((a) => store.get(a)).filter(Boolean), gone, endPoint,
      (a) => a.locked || held.has(a.id));
    const step = apply([...frees, ...ids.map((id) => ({ op: 'delete', id }))]);
    setSelection(new Set());
    toast(ids.length === 1 ? t('select.deletedOne') : t('select.deleted', { n: ids.length }),
      step ? { action: t('common.undo'), onAction: () => undoStep(step) } : {});
  }

  // ---- undo and redo (whiteboard-frontend.md, section 12) ----

  // What undo or redo did: a short hint that says what (#218), or, when part
  // of it was left as someone changed it after me, a Toast that names them and
  // the element, with Show (#219). The toolbar buttons follow.
  function afterReplay(done, redo = false) {
    renderUndo();
    if (!done) return;
    if (done.skipped) { conflictToast(done.skippedIds || []); return; }
    const text = didText(t, done.did, redo);
    if (text) toast(text, { duration: UNDO_HINT_MS });
  }
  function undo() {
    if (!canChange()) return;
    closeEditor(true);
    naming?.close(true);
    afterReplay(history.undo());
  }
  function redo() {
    if (!canChange()) return;
    closeEditor(true);
    naming?.close(true);
    afterReplay(history.redo(), true);
  }

  // Who last changed element `id`: the person holding it, else the caller of
  // the host's last copy, by their presence or as its author; else "Someone".
  function changedBy(id) {
    const p = held.get(id);
    if (p) return nameTag(p);
    const el = store.server(id) || store.get(id);
    if (!el) return t('who.someone');
    const q = (lastReply?.presence || []).find((x) => x.caller === el.updated_by);
    if (q) return nameTag({ ...q, via: el.via === 'pana' ? 'pana' : q.via });
    if (el.author === el.updated_by && el.author_name) return nameTag({ name: el.author_name, via: el.via });
    return t('who.someone');
  }
  // An element as the conflict Toast names it: its text on one line, cut
  // short, or its type. A table is named by its type.
  function elementName(el) {
    const s = el.type === 'table' ? '' : plainText([el]).replace(/\s+/g, ' ').trim();
    if (!s) return t(`mirror.type.${el.type}`);
    return s.length > UNDO_NAME_MAX ? `${s.slice(0, UNDO_NAME_MAX - 1).trimEnd()}…` : s;
  }
  function conflictToast(ids) {
    const found = ids.map((id) => store.get(id) || store.server(id)).filter(Boolean);
    if (!found.length) { toast(t('undo.changedSince')); return; }
    // Count every element left, found or not, so none goes unmentioned.
    const text = ids.length === 1
      ? t('undo.changedBy', { name: changedBy(found[0].id), what: elementName(found[0]) })
      : t('undo.changedMany', { n: ids.length });
    const live = found.map((el) => el.id).filter((id) => store.has(id));
    if (!live.length) { toast(text); return; }
    toast(text, { action: t('undo.show'), duration: UNDO_CONFLICT_MS, onAction: () => showElements(live) });
  }
  // Select these elements and bring the first into the middle of the view.
  function showElements(ids) {
    if (!alive) return;
    const live = ids.filter((id) => store.has(id) && !held.has(id));
    const b = elementBox(ids[0], true) || grid.boxes.get(ids[0]);
    if (b) {
      const z = canvas.camera.zoom;
      canvas.setCamera({ ...canvas.camera, x: b.x + b.w / 2 - canvas.width / 2 / z, y: b.y + b.h / 2 - canvas.height / 2 / z }, true);
    }
    if (live.length) setSelection(new Set(live));
    area.focus({ preventScroll: true });
  }
  function undoStep(step) {
    if (!alive || !canChange()) return;
    afterReplay(history.undoStep(step));
  }

  // ---- copy, paste and duplicate (whiteboard-frontend.md, section 13) ----

  // The selection (or `from`) with each selected section's contents now
  // (locked ones too), as copyItems keeps them.
  function copied(from = selection) {
    const picked = [...from].map((id) => store.get(id)).filter(Boolean);
    const frames = picked.filter((el) => el.type === 'section');
    const ids = new Set(picked.map((el) => el.id));
    if (frames.length) {
      const near = new Set();
      for (const f of frames) for (const id of grid.query(f)) near.add(id);
      const c = contentsOf(frames, [...near].map((id) => store.get(id)).filter(Boolean),
        (el) => elementBox(el.id, true), () => false);
      for (const id of c.ids) ids.add(id);
    }
    const els = [...ids].map((id) => store.get(id)).filter(Boolean);
    return copyItems(els, endPoint);
  }

  // Copy: the in-memory clipboard, and the text for the system clipboard.
  // Answers the text, or null when nothing is selected.
  function copy() {
    if (!selection.size) return null;
    const items = copied();
    if (!items.length) return null;
    const text = plainText(items);
    clipboard.put(items, text);
    toast(t('clip.copied'));
    return text;
  }

  // The last pointer position over the board, in board units; null when the
  // pointer is not over it. A paste lands there.
  let pointer = null;
  area.addEventListener('pointermove', (e) => { if (e.target === canvas.overlay) pointer = boardPoint(e); });
  area.addEventListener('pointerleave', () => { pointer = null; });

  // Paste `items` moved by (dx, dy), or else at the pointer, next to the
  // originals if they are in view, or in the middle of the view. The pasted
  // elements become the selection. One undo step, named `label` in the hint.
  function pasteItems(items, offset = null, label = 'paste') {
    if (!canChange() || !items || !items.length) return;
    if (store.size + items.length > MAX_ELEMENTS) { toastError(t, { code: 'limit_reached' }); return; }
    const b = boundsOf(items) || { x: 0, y: 0, w: 0, h: 0 };
    let dx, dy;
    if (offset) [dx, dy] = offset;
    else {
      const view = viewRect(canvas.camera, canvas.width, canvas.height);
      const inView = b.x < view.x + view.w && b.x + b.w > view.x && b.y < view.y + view.h && b.y + b.h > view.y;
      const [cx, cy] = pointer || (inView ? [b.x + b.w / 2 + DOT_SPACING, b.y + b.h / 2 + DOT_SPACING]
        : [view.x + view.w / 2, view.y + view.h / 2]);
      dx = cx - (b.x + b.w / 2);
      dy = cy - (b.y + b.h / 2);
    }
    closeEditor(true);
    naming?.close(true);
    const { changes, ids } = pasteChanges(items, { top: store.zRange().top, dx, dy });
    apply(changes, { label });
    setSelection(new Set(ids));
    area.focus({ preventScroll: true });
  }

  // Text from another app: one text box at the pointer, or in the middle of the view.
  function pasteText(s) {
    if (!canChange()) return;
    const view = viewRect(canvas.camera, canvas.width, canvas.height);
    const [x, y] = pointer || [view.x + view.w / 2, view.y + view.h / 2];
    const base = newTextBox(store, { x, y });
    const el = { ...base, text: pastedText(s) };
    Object.assign(el, fitFields(el));
    closeEditor(true);
    apply([{ op: 'create', el }], { label: 'paste' });
    setSelection(new Set([el.id]));
  }

  // Duplicate: a copy and paste in one step, one grid step away (or moved by
  // `offset`, the drop point of an Alt-drag, with `from` the elements the drag
  // moved). The clipboard is not touched.
  function duplicate(offset = [DOT_SPACING, DOT_SPACING], from = selection) {
    if (!canChange() || !from.size) return;
    pasteItems(copied(from), offset, 'duplicate');
  }

  // The system clipboard's events reach the focused board area. Ctrl or Cmd
  // plus C or V starts a short wait: if the event has not come by then (the
  // frame may not pass it on), the in-memory clipboard is used alone.
  let copyWait = null;
  let pasteWait = null;
  let pastedLate = 0; // when the wait pasted alone: a paste event after it is the same press
  // The system clipboard may change line ends on the way, so compare without them.
  const sameText = (a, b) => String(a).replace(/\r\n?/g, '\n').trim() === String(b).replace(/\r\n?/g, '\n').trim();
  const onCopy = (e) => {
    if (e.target !== area) return;
    clearTimeout(copyWait);
    copyWait = null;
    const text = pickedRange() && !editor ? copyCells() : copy();
    if (text === null) return;
    e.preventDefault();
    e.clipboardData?.setData('text/plain', text);
  };
  const onPaste = (e) => {
    if (e.target !== area) return;
    clearTimeout(pasteWait);
    pasteWait = null;
    e.preventDefault();
    if (pastedLate && Date.now() - pastedLate < 1000) { pastedLate = 0; return; }
    pastedLate = 0;
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (cellRangeToChange() && !editor) { if (text !== '') pasteCells(text); else if (cellClip !== null) pasteCells(cellClip); return; }
    if (!clipboard.empty && sameText(text, clipboard.text())) pasteItems(clipboard.items());
    else if (text.trim()) pasteText(text);
    else if (!clipboard.empty) pasteItems(clipboard.items());
  };
  area.addEventListener('copy', onCopy);
  area.addEventListener('paste', onPaste);
  cleanups.push(() => { clearTimeout(copyWait); clearTimeout(pasteWait); });

  // Keys for undo, redo, copy, paste and duplicate. Answers true when used.
  function clipKey(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
    const k = e.key.toLowerCase();
    if (k === 'z' || (k === 'y' && e.ctrlKey && !e.shiftKey)) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) redo(); else undo();
      return true;
    }
    if (e.shiftKey) return false;
    if (k === 'd') { e.preventDefault(); duplicate(); return true; }
    if (k === 'c') {
      clearTimeout(copyWait);
      copyWait = setTimeout(() => {
        copyWait = null;
        const text = pickedRange() && !editor ? copyCells() : copy();
        if (text !== null) navigator.clipboard?.writeText(text).catch(() => {});
      }, PASTE_WAIT_MS);
      return true;
    }
    if (k === 'v') {
      clearTimeout(pasteWait);
      pastedLate = 0;
      pasteWait = setTimeout(() => {
        pasteWait = null;
        if (cellRangeToChange() && !editor) {
          if (cellClip === null) return;
          pastedLate = Date.now();
          pasteCells(cellClip);
          return;
        }
        if (clipboard.empty) return;
        pastedLate = Date.now();
        pasteItems(clipboard.items());
      }, PASTE_WAIT_MS);
      return true;
    }
    return false;
  }

  function onMenu(value) {
    if (value === 'lock' || value === 'unlock') { toggleLock(); return; }
    if (value === 'duplicate') { duplicate(); return; }
    if (value === 'copy') {
      const text = copy();
      if (text !== null) navigator.clipboard?.writeText(text).catch(() => {});
      return;
    }
    if (value === 'section') { sectionFromSelection(); return; }
    const els = [...selection].map((id) => store.get(id)).filter((el) => el && !el.locked)
      .sort((a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : 0));
    if (value === 'delete') { deleteSelection(); return; }
    if (!els.length) return;
    if (value === 'label') { edit(els[0].id); return; }
    if (value === 'straight' || value === 'elbow') { lastStyle = value; applySelected(() => ({ style: value }), 'arrow'); return; }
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

  // Tables first: their handles and cells take the pointer before select.js.
  const tables = attachTable({
    view: canvas, area, store, state, canEdit: canChange, tool: () => toolbar.tool(), isSpace: () => hand.isSpace(),
    selection: () => selection, held: { has: (id) => held.has(id) },
    geo: (el) => tableGeometry(live(el), layout, tokens),
    chrome: (el, sx, sy, hover) => chromeAt(tableChrome(tableGeometry(live(el), layout, tokens), canvas.camera), sx, sy, hover),
    plusHover: (el, sx, sy) => plusHover(tableChrome(tableGeometry(live(el), layout, tokens), canvas.camera), sx, sy),
    cellAt, editCell, editing: (id, key) => !!editor && editor.id === id && cellEdit === key, editorOpen: () => !!editor,
    apply, sized: (el) => tableSize(el, layout, tokens),
    resizing: (el) => {
      const was = state.resize ? state.resize.el : null;
      state.resize = el ? { el } : null;
      canvas.markScene();
      canvas.markOverlay();
      return was;
    },
    markOverlay: () => canvas.markOverlay(),
    partChanged: () => { state.table.cell = null; state.table.focus = null; state.table.picked = false; refreshOptions(); },
    cellRange: () => pickedRange(), selectCells,
    toast: (key) => toast(t(key)),
  });
  cleanups.push(() => tables.destroy());

  // The arrow being drawn keeps one id from press to release; a new one after.
  let draftId = newId();
  const select = attachSelect({
    view: canvas, area, store, grid, state, held: { has: (id) => held.has(id) },
    get selection() { return selection; },
    tool: () => toolbar.tool(), isSpace: () => hand.isSpace(), canEdit: canChange,
    showPlus: () => canChange() && !editor,
    setSelection, apply, edit, quickAdd, frontZ, quickLink, setPlusHover, setPlusSide, place, placeAt, showHeld, deleteSelection, resized,
    hit, carried, snapTargets, rename: renameSection, toggleLock, say: (key) => toast(t(key)), duplicate: (dx, dy, ids) => duplicate([Math.round(dx), Math.round(dy)], ids),
    drawnBox: (el) => drawnBox(el, layout, tokens),
    near: nearArrow, reach: arrowReach, arrowGeo: (el) => arrowGeo(el), endAt, finishArrow, moved,
    draftArrow: (from, to) => ({ ...newArrow(store, from, to, lastStyle), id: draftId }),
    setWidth: (el, wide) => {
      const w = stickyWidth(wide);
      apply([{ op: 'set', id: el.id, fields: { wide, w, h: heightFor({ ...el, w }) } }]);
    },
    contextMenu: (x, y) => !voting.mode() && window.PanaContextMenu?.open(area,
      menuItems(t, [...selection].map((id) => store.get(id)).filter(Boolean), undefined, canChange()), onMenu, x, y),
    // A right-click on empty board offers Paste, at the click (issue #45).
    emptyMenu: (x, y, bx, by) => {
      const items = emptyMenuItems(t, { canPaste: canChange() && !voting.mode() && !clipboard.empty });
      if (!items.length) return;
      window.PanaContextMenu?.open(area, items, (value) => {
        if (value !== 'paste') return;
        pointer = [bx, by];
        pasteItems(clipboard.items());
      }, x, y);
    },
    markScene: () => { canvas.markScene(); refreshOptions(); },
    markOverlay: () => canvas.markOverlay(),
  });
  cleanups.push(() => select.destroy());

  // ---- chrome ----

  const zoomTo = (z) => canvas.setCamera(zoomAt(canvas.camera, z, canvas.width / 2, canvas.height / 2), true);
  // The camera a board opens at: on a phone, never so far out that text cannot
  // be read (issue #44); "Fit" still fits everything.
  const openFit = () => (phone ? fitReadable : fit)([...grid.boxes.values()], canvas.width, canvas.height);
  const fitAll = (byUser) => canvas.setCamera(fit([...grid.boxes.values()], canvas.width, canvas.height), byUser);
  const zoom = makeZoom({
    t, lang,
    onOut: () => zoomTo(stepZoom(canvas.camera.zoom, -1)),
    onIn: () => zoomTo(stepZoom(canvas.camera.zoom, 1)),
    onReset: () => zoomTo(1),
    onFit: () => fitAll(true),
    onHelp: phone ? null : () => help(),
    phone,
  });
  const back = makeBackToContent({ t, onClick: () => fitAll(true) });
  // Undo and redo are also in the toolbar (product 6.1), for those who can edit.
  const undoButton = undoIconButton('undo', t('undo.undo'), 'Ctrl+Z', () => undo());
  const redoButton = undoIconButton('redo', t('undo.redo'), 'Ctrl+Shift+Z', () => redo());
  const undoGroup = h('div', { className: 'pana-button-group pana-button-group--elevated board-undo', role: 'group',
    'aria-label': t('undo.label') }, undoButton, redoButton);
  function undoIconButton(name, label, keys, onClick) {
    const b = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-icon-button pana-button--sm',
      'aria-label': label, 'aria-keyshortcuts': keys.replace('Ctrl', 'Control'), onClick }, icon(name, 'pana-icon pana-icon--sm'));
    window.PanaTooltip?.attach(b, t('tool.withKey', { name: label, key: keys }));
    return b;
  }
  function renderUndo() {
    undoGroup.hidden = !canEdit();
    // During a round they stay in place, greyed out, with the read-only tooltip.
    const off = readOnlyNow();
    for (const [b, can, label, keys] of [[undoButton, history.canUndo(), t('undo.undo'), 'Ctrl+Z'],
      [redoButton, history.canRedo(), t('undo.redo'), 'Ctrl+Shift+Z']]) {
      b.disabled = !off && !can;
      b.toggleAttribute('aria-disabled', off);
      if (off) b.setAttribute('aria-disabled', 'true');
      window.PanaTooltip?.attach(b, '')?.setText(off ? t('vote.read_only') : t('tool.withKey', { name: label, key: keys }));
    }
  }

  // The board read-only while a round runs (#169): tools, undo and the board
  // menu greyed out in place. Called when the gate opens or closes.
  function renderReadOnly() {
    toolbar.setReadOnly(readOnlyNow(), t('vote.read_only'));
    renderUndo();
    renderChrome();
    canvas.markOverlay();
  }
  const tools = phone
    ? h('p', { className: 'board-phone-hint' }, t('phone.hint'))
    : h('div', { className: 'board-tools' }, undoGroup, toolbar.el, voting.button());

  // ---- the hidden list (whiteboard-frontend.md, section 18) ----

  let focusId = null; // the element whose list item has the keyboard focus
  const inView = () => [...grid.query(viewRect(canvas.camera, canvas.width, canvas.height))]
    .map((id) => store.get(id)).filter(Boolean);
  // The section an element sits in: the top one whose frame holds its centre.
  function sectionOf(el) {
    const b = el.type === 'arrow' ? null : elementBox(el.id, true);
    if (!b) return null;
    let best = null;
    for (const id of sections) {
      const sec = store.get(id);
      if (sec && sec.id !== el.id && centreInside(sec, b) && (!best || sec.z > best.z)) best = sec;
    }
    return best;
  }
  const mirror = makeMirror({
    t,
    list: inView,
    name: (el) => mirrorName(t, el, { author: (x) => authorLabel(x) || '', sectionOf, get: (id) => store.get(id) }),
    onFocus: (id) => {
      focusId = id;
      if (canChange() && !voting.mode()) setSelection(new Set([id]));
      canvas.markOverlay();
    },
    onBlur: () => { focusId = null; canvas.markOverlay(); },
    onEdit: (id) => {
      const el = store.get(id);
      if (!el || !canChange()) return;
      if (el.type === 'section') renameSection(id); else edit(id);
    },
    onDelete: (id) => {
      if (!canChange()) return;
      setSelection(new Set([id]));
      deleteSelection();
      area.focus({ preventScroll: true });
    },
  });
  cleanups.push(() => mirror.destroy());
  bottom.append(back.el, h('div', { className: 'board-bottom__row' }, h('span'), tools, phone ? null : mirror.el, zoom.el));
  if (phone) root.append(mirror.el);

  // ---- the hint on an empty board (whiteboard-frontend.md, section 19) ----

  const emptyHint = h('div', { className: 'board-empty', role: 'status', hidden: true });
  canvas.domLayer.append(emptyHint);
  let loaded = false;
  function renderEmpty() {
    const show = loaded && store.size === 0;
    if (show === !emptyHint.hidden && emptyHint.dataset.role === String(canEdit())) return;
    emptyHint.hidden = !show;
    emptyHint.dataset.role = String(canEdit());
    if (!show) return;
    const key = (k) => h('kbd', {}, k);
    const body = canEdit()
      ? [t('empty.press'), ' ', key('S'), ' ', t('empty.forSticky'), ' ', t('empty.hold'), ' ', key(t('empty.space')), ' ',
        t('empty.toMove'), ' ', t('empty.askPana')]
      : [phone ? t('empty.phone') : t('empty.viewer')];
    emptyHint.replaceChildren(h('div', { className: 'pana-empty-state' },
      h('div', { className: 'pana-empty-state__icon', 'aria-hidden': 'true' },
        icon('sticky-note', 'pana-icon pana-icon--lg pana-icon--secondary')),
      h('div', { className: 'pana-empty-state__text' },
        h('h2', { className: 'pana-empty-state__title' }, t('empty.title')),
        h('p', { className: 'pana-empty-state__description' }, body))));
  }

  // ---- PNG export (whiteboard-frontend.md, section 17) ----

  let lastExport = null;
  let exportPanel = null; // the open export dialog, closed with the board
  // `ids` and, for each section among them, what is inside its frame.
  function withContents(ids) {
    const picked = [...ids].map((id) => store.get(id)).filter(Boolean);
    const frames = picked.filter((el) => el.type === 'section');
    const out = new Set(picked.map((el) => el.id));
    if (frames.length) {
      const near = new Set();
      for (const f of frames) for (const id of grid.query(f)) near.add(id);
      const c = contentsOf(frames, [...near].map((id) => store.get(id)).filter(Boolean),
        (el) => elementBox(el.id, true), () => false);
      for (const id of c.ids) out.add(id);
    }
    return [...out].map((id) => store.get(id)).filter(Boolean);
  }
  function exportBoard() {
    if (!canChange()) return;
    closeEditor(true);
    naming?.close(true);
    const secs = [...sections].map((id) => store.get(id)).filter(Boolean).sort((a, b) => (a.y - b.y) || (a.x - b.x))
      .map((el) => ({ id: el.id, name: el.name }));
    exportPanel?.close();
    const panel = openExport({
      t, selected: selection.size, sections: secs,
      onExport: async ({ what, sectionId, scale }) => {
        if (!alive) return;
        const els = what === 'selection' ? withContents(selection)
          : what === 'section' ? withContents(new Set([sectionId])) : [...store.all()];
        const v = voting.state();
        const votes = v && v.ended && v.totals ? { totals: v.totals, top: topIds(v.totals) } : null;
        try {
          // The browser may refuse a canvas this large (renderPng throws).
          const out = renderPng(els.map((el) => live(el)), {
            tokens, layout, authorLabel, scale, placeholder: '', votes,
            arrowGeo: (el) => arrowGeo(el, true), drawnBox: (el) => drawnBox(el, layout, tokens),
          });
          if (!out) { toast(t('export.nothing')); return; }
          const name = fileName(board.name);
          const blob = await download(out.canvas, name);
          lastExport = { name, width: out.width, height: out.height, shrunk: out.shrunk, bytes: blob.size, count: els.length };
          if (out.shrunk) toast(t('export.shrunk'));
        } catch {
          toast(t('export.failed'));
        }
      },
    });
    exportPanel = panel;
    panel.el.addEventListener('close', () => { if (exportPanel === panel) exportPanel = null; });
  }

  // ---- the shortcuts panel and the tips (whiteboard-frontend.md, section 19) ----

  let helpPanel = null;
  function help() {
    if (phone || helpPanel) return;
    helpPanel = openHelp({ t, role: role || 'viewer' });
    const was = helpPanel;
    was.el.addEventListener('close', () => { if (helpPanel === was) helpPanel = null; });
  }
  let tips = null;
  cleanups.push(() => tips?.close());
  function startTips() {
    if (phone || tips) return;
    tips = showTips({
      t, role: role || 'viewer', board: board.name,
      anchor: (id) => (id === 'sticky' ? toolbar.el.querySelector('[value="sticky"]')
        : id === 'move' ? toolbar.el.querySelector('[value="hand"]')
          : id === 'pana' ? title.firstElementChild : null),
    });
  }

  canvas.onCamera((cam, byUser) => {
    if (byUser) touched = true;
    zoom.update(cam.zoom);
    back.show(grid.size > 0 && grid.query(viewRect(cam, canvas.width, canvas.height)).size === 0);
    mirror.update();
    onCamera?.(cam);
  });

  // The board's keys. Answers true when the key was used.
  function boardKey(e) {
    if (clipKey(e)) return true; // C and V keep their default, so the copy and paste events come
    if (cellKeys(e) || tables.key(e) || select.key(e)) { e.preventDefault(); return true; }
    if (e.shiftKey && e.code === 'Digit1' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      fitAll(true);
      return true;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (e.key === '?') { e.preventDefault(); help(); return true; }
    // Escape does not leave voting mode, and no tool key works during a round (#169).
    if (readOnlyNow() && (e.key === 'Escape' || (e.key.length === 1 && toolbar.keyFor(e.key)))) return true;
    if (e.key === 'Escape') { toolbar.setTool(canEdit() ? 'select' : 'hand'); onTool(toolbar.tool()); return true; }
    const tool = e.key.length === 1 ? toolbar.keyFor(e.key) : null;
    if (tool) { e.preventDefault(); toolbar.setTool(tool); onTool(tool); return true; }
    return false;
  }
  // Listened for on the document (issue #36): a clicked button of the board
  // (a tool, zoom, the options bar, a tip's "Got it") keeps the focus, or leaves
  // it on <body>, and the next key must still reach the board. ui/keys.js says
  // which keys are the board's. A key taken from elsewhere brings the focus back
  // to the board area, so the next ones (Space, the arrows, the copy and paste
  // events) land there too.
  // A dialog, or an auto Popover (a menu, the table picker), keeps the keys;
  // tooltips and the tips are manual Popovers and do not.
  const dialogOpen = () => {
    try { return !!document.querySelector('dialog[open], [popover="auto"]:popover-open'); }
    catch { return !!document.querySelector('dialog[open]'); }
  };
  // Text selected on the page (not in the board area): Ctrl or Cmd plus C copies
  // it, and the board must not put its own copy over it.
  const pageText = () => {
    const sel = document.getSelection?.();
    return !!sel && !sel.isCollapsed && !area.contains(sel.anchorNode);
  };
  const onKey = (e) => {
    const from = boardKeySource(e, { area, root, dialogOpen: dialogOpen(), pageText: pageText() });
    if (!from) return;
    const before = document.activeElement;
    if (!boardKey(e) || from === 'area') return;
    // A key that moved the focus itself (Enter opens the editor or the section's
    // name, "?" the shortcuts panel) keeps it there: taking it back would close them.
    if (alive && root.isConnected && document.activeElement === before) area.focus({ preventScroll: true });
  };
  document.addEventListener('keydown', onKey);
  cleanups.push(() => document.removeEventListener('keydown', onKey));

  function renderToolbar() {
    // A phone has no tools but the hand, whatever the role.
    const tb = makeToolbar({ t, role: phone ? 'viewer' : role || 'viewer', onTool, decorate });
    toolbar.el.replaceWith(tb.el);
    toolbar = tb;
    toolbar.setReadOnly(readOnlyNow(), t('vote.read_only'));
    if (voting.mode()) toolbar.setTool('hand');
    voting.button();
  }

  // whiteboard-frontend.md, section 15: the board menu (ui/menu.js); who is here;
  // "View only" for viewers.
  function renderChrome() {
    mirror.setLabel(board.name);
    if (phone) {
      // The phone view (mockup Phone.dc.html): the name and "View only", who is here.
      title.replaceChildren(h('h1', { className: 'board-name board-name--phone' }, board.name),
        h('span', { className: 'pana-badge' }, t('phone.viewOnly')));
      topEnd.replaceChildren(who.el, boardTimer.trigger);
      renderNotices();
      return;
    }
    title.replaceChildren(makeBoardMenu({ t, name: board.name, role, onList: () => leave(), onRename: rename, onMembers: members,
      onExport: canEdit() ? exportBoard : null, readOnly: readOnlyNow() }));
    // Small, like every control on the board (spec #178, part C).
    const membersButton = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm', onClick: members },
      icon('user-group', 'pana-icon pana-icon--sm'), t('board.members'));
    topEnd.replaceChildren(who.el, boardTimer.trigger, membersButton);
    renderNotices();
  }

  function renderNotices() {
    const list = [];
    if (status === 'offline') list.push(banner(t('error.offline'), 'warning'));
    if (phone) list.push(banner(t('phone.text'), 'info', t('phone.title')));
    else if (role === 'viewer' && !voting.state()) list.push(banner(t('board.viewOnly')));
    const bar = voting.bar();
    if (bar) list.push(bar);
    notices.replaceChildren(...list);
  }

  function renderVoting() {
    voting.button();
    renderNotices();
  }

  function rename() {
    openRename({ t, api, board, onRenamed: (b) => { board = { ...board, name: b.name }; renderChrome(); onRenamed?.(b); } });
  }
  function members() {
    // A role change (an Admin unmarked, say) arrives with the next pull.
    // Read-only on a phone (product 6.11).
    // While a round runs it opens read-only, like on a phone (#169, mockup 5b).
    openMembers({ t, api, board, role, phone: phone || readOnlyNow(), onLeave: (err) => leave(err), onRoleChanged: () => sync?.hint() });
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
    renderUndo();
    renderEmpty();
    canvas.markOverlay();
  }

  // ---- the sync loop ----

  function onReply(reply) {
    lastReply = reply;
    if (reply.role) setRole(reply.role);
    who.update(reply.presence || []);
    boardTimer.receive(reply.timer);
    voting.fromReply(reply);
    held = heldByOthers(reply);
    // Someone held first: drop it from my selection, and from the editor.
    const lost = [...selection].filter((id) => held.has(id));
    if (lost.length) {
      if (editor && lost.includes(editor.id)) closeEditor(false);
      setSelection(new Set([...selection].filter((id) => !held.has(id))));
      showHeld(lost[0]);
    }
    const start = performance.now();
    {
      // Someone else's change, or my Pana's: frame it in their colour with
      // their name, as FigJam does, until a while after their last change.
      const theirs = (reply.changes || []).filter((c) => !(c.updated_by === reply.me && c.via !== 'pana'));
      applyGlow(glow, theirs, (c) => editorOf(c, reply), start, (c) => lastLooks.get(c.id) || null);
      lastLooks.clear();
      // A Pana's several new cards appear one by one, each glowing as it lands.
      const plan = planReveal(theirs, (c) => newIds.has(c.id), start, { reduced: reducedMotion() });
      newIds.clear();
      for (const { id, at } of plan) {
        revealing.set(id, at);
        const g = glow.get(id);
        if (g) glow.set(id, { ...g, start: at });
        const timer = setTimeout(() => {
          revealTimers.delete(timer);
          if (revealing.get(id) === at) revealing.delete(id);
          canvas.markScene();
          canvas.markOverlay();
        }, at - start);
        revealTimers.add(timer);
      }
      if (plan.length) canvas.markScene();
      if (glow.size) animateGlow();
    }
    canvas.markOverlay();
  }

  // Who made change `c`: their presence when they are here, else the
  // element's author when it is the same caller; the tint comes from the caller.
  function editorOf(c, reply) {
    const p = (reply.presence || []).find((x) => x.caller === c.updated_by);
    const el = store.get(c.id);
    const name = p ? p.name : (el && el.author === c.updated_by ? el.author_name : '');
    const panaName = (p && p.pana_name) || (c.via === 'pana' && reply.pana_names ? reply.pana_names[c.updated_by] || '' : '');
    return { caller: c.updated_by, name: name || '', pana_name: panaName, color: p ? p.color : tintOf(c.updated_by || ''), via: c.via === 'pana' ? 'pana' : '' };
  }

  // Elements as they looked just before the host deleted them (sync's
  // beforeMerge), for the ghost that shows who removed them.
  const lastLooks = new Map();
  const newIds = new Set(); // ids this reply brings that were not here before
  const revealTimers = new Set();
  cleanups.push(() => { for (const tm of revealTimers) clearTimeout(tm); revealTimers.clear(); });
  function rememberDeleted(changes) {
    for (const c of changes) {
      if (!c.deleted && !store.get(c.id)) newIds.add(c.id);
      if (!c.deleted) continue;
      const el = store.get(c.id);
      if (el) lastLooks.set(c.id, el);
    }
  }

  let glowFrame = 0;
  let glowTimer = 0;
  const lifeOf = (g) => (g.ghost ? GHOST_MS : GLOW_MS);
  function animateGlow() {
    if (!alive) return;
    if (reducedMotion()) {
      // No animation: one redraw when the next entry ends.
      if (glowTimer) clearTimeout(glowTimer);
      const now = performance.now();
      let next = Infinity;
      for (const g of glow.values()) next = Math.min(next, g.start + lifeOf(g) - now);
      if (next === Infinity) return;
      glowTimer = setTimeout(() => {
        glowTimer = 0;
        const t = performance.now();
        for (const [id, g] of glow) if (t - g.start >= lifeOf(g)) glow.delete(id);
        canvas.markOverlay();
        if (glow.size) animateGlow();
      }, Math.max(0, next) + 5);
      return;
    }
    if (glowFrame) return;
    glowFrame = requestAnimationFrame(() => {
      glowFrame = 0;
      const now = performance.now();
      for (const [id, g] of glow) if (now - g.start >= lifeOf(g)) glow.delete(id);
      canvas.markOverlay();
      if (glow.size) animateGlow();
    });
  }

  // New z keys that bring `ids` above everything else, keeping their own
  // order; empty when they already are on top.
  function frontZ(ids) {
    const cmp = (a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : 0);
    const els = [...ids].map((id) => store.get(id)).filter((el) => el && !el.locked).sort(cmp);
    if (!els.length) return new Map();
    const low = els[0].z;
    const under = [...store.all()].some((x) => !ids.has(x.id) && x.z > low && x.type !== 'arrow');
    if (!under) return new Map();
    let top = store.zRange().top;
    const out = new Map();
    for (const el of els) { top = zAbove(top); out.set(el.id, top); }
    return out;
  }

  function onRefused(refused) {
    // A refused change is no longer mine to undo (section 7).
    history.forget(new Set(refused.map((r) => r.id)), { latest: true });
    const counts = {};
    for (const r of refused) counts[r.code] = (counts[r.code] || 0) + 1;
    const code = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const first = refused.find((r) => r.code === code);
    if (code === 'too_large' && first && store.get(first.id)?.type === 'table') { toast(t('table.tooLarge')); return; }
    const p = first && held.get(first.id);
    toastError(t, { code }, { name: p ? nameTag(p) : t('who.someone') });
  }

  function startSync(since) {
    sync = makeSync({
      api, store, boardId, since, phone,
      holding,
      // After the grace send, no element changes until the round ends (#169).
      maySend: () => grace.maySend(liveVote),
      hidden: () => document.hidden,
      onReply, beforeMerge: rememberDeleted,
      onRefused,
      onStatus: (s) => { status = s; renderNotices(); canvas.markOverlay(); },
      onLeave: (err) => leave(err),
      onReload: () => reload(),
      onError: (err, ids) => {
        if (ids && ids.size) history.forget(ids, { latest: true });
        // A change that reached the host after the round's grace window (#169).
        if (grace.refused(err && err.code) === 'lost') toast(t('vote.change_lost'));
        else toastError(t, err);
      },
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
  // Closing the tab: the last call the browser still allows.
  const onPageHide = () => autoThumb();
  window.addEventListener('pagehide', onPageHide);
  cleanups.push(() => window.removeEventListener('pagehide', onPageHide));
  cleanups.push(() => { if (thumbTimer) clearTimeout(thumbTimer); });

  // ---- loading ----

  function showFailure(err) {
    const { key, retry } = loadFailure(err, 'error.offline');
    loading.replaceChildren(h('div', { className: 'board-failure' },
      h('p', {}, t(key)),
      retry && h('button', { type: 'button', className: 'pana-button pana-button--secondary', onClick: () => { loading.replaceChildren(spinner(t('common.loading'))); load(); } },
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

  // whiteboard-frontend.md, section 8: page by page, drawn as they arrive, then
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
        if (isFirst) canvas.setCamera(savedCamera || openFit());
      });
    } catch (err) {
      if (!alive) return;
      if (LEAVE_CODES.has(err.code)) { leave(err); return; }
      showFailure(err);
      return;
    }
    if (!first) return;
    if (!touched) canvas.setCamera(openFit());
    else canvas.setCamera(canvas.camera);
    loading.hidden = true;
    toolbar.setDisabled(false);
    performance.mark('whiteboard:open'); // open to tools on; the speed script reads it
    area.focus({ preventScroll: true });
    loaded = true;
    renderEmpty();
    mirror.update();
    startSync(first.as_of);
    startTips();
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
  window.whiteboardDebug = {
    elements: () => [...store.all()].map((el) => ({ ...el })),
    selection: () => [...selection],
    held: () => Object.fromEntries([...held].map(([id, p]) => [id, p.name])),
    presence: () => (lastReply ? lastReply.presence : []),
    camera: () => ({ ...canvas.camera }),
    hover: () => state.hover,
    // Quick-add (issue #178): the side whose plus shows, whether it is drawn
    // (not while its preview shows), and what the preview shows: the new
    // element and the joining arrow's route, or null.
    plus: () => ({ side: state.plusSide, drawn: !!state.plusSide && !state.plus && !!state.hover }),
    preview: () => { const p = plusPreview(); return p ? { el: { ...p.el }, route: p.geo ? p.geo.points.map((q) => [...q]) : null } : null; },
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
    // A section's name box, in board units at the current zoom; the open name field.
    nameBox: (id) => { const el = store.get(id); return el && el.type === 'section' ? nameBoxOf(el) : null; },
    naming: () => (naming ? naming.id : null),
    // A table's rows and columns as drawn, in board units.
    tableGeo: (id) => {
      const el = store.get(id);
      if (!el || el.type !== 'table') return null;
      const g = tableGeometry(live(el), layout, tokens);
      return { x: g.x, y: g.y, w: g.w, h: g.h, cols: g.cols.map((c) => ({ ...c })), rows: g.rows.map((r) => ({ ...r })) };
    },
    tablePart: () => state.table.part,
    tableRange: () => { const r = pickedRange(); return r ? { anchor: r.anchor, focus: r.focus } : null; },
    editCell: () => cellEdit,
    // An arrow's route and label box as drawn, in board units.
    route: (id) => { const el = store.get(id); const g = el && arrowGeo(el); return g ? g.points.map((p) => [...p]) : null; },
    labelBox: (id) => { const el = store.get(id); const g = el && arrowGeo(el); return g && g.label ? { ...g.label.box } : null; },
    linkAt: (bx, by) => linkAtPoint(bx, by),
    busy: () => store.busy(),
    frames: () => canvas.frameTimes(),
    // Only what this browser has: my own votes while a round runs, totals after.
    vote: () => (voting.state() ? JSON.parse(JSON.stringify(voting.state())) : null),
    voting: () => voting.mode(),
    voteBusy: () => voting.busy(),
    voteBox: (id) => voteBox(id),
    phone: () => phone,
    thumb: () => ({ changed: thumbChanged, version: thumbVersion, idle: !!thumbTimer }),
    lastExport: () => (lastExport ? { ...lastExport } : null),
    focused: () => focusId,
  };
  cleanups.push(() => { delete window.whiteboardDebug; });

  load();

  return {
    destroy() {
      helpPanel?.close();
      exportPanel?.close();
      closeEditor(true);
      naming?.close(true);
      autoThumb(); // leaving a board this browser changed: its picture
      sync?.flush(); // leaving with unsent changes: send them one last time
      alive = false;
      if (glowFrame) cancelAnimationFrame(glowFrame);
      if (glowTimer) clearTimeout(glowTimer);
      for (const fn of cleanups.reverse()) fn();
    },
  };
}
