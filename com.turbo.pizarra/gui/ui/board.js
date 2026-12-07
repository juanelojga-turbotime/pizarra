// The board screen (pizarra-frontend.md, sections 8 to 10; mockup Board.dc.html).
// Step 2: an empty canvas you can move around in. The board is loaded through
// get_board pages; element boxes are kept for fit and "Back to content", but
// nothing is drawn for them until step 3 (and no pull loop runs yet).
import { h, spinner } from './dom.js';
import { icon } from '../icons.js';
import { makeView } from '../canvas/view.js';
import { drawScene } from '../canvas/scene.js';
import { readTokens, watchTheme } from '../canvas/tokens.js';
import { SpatialGrid } from '../canvas/grid.js';
import { fit, stepZoom, zoomAt, viewRect } from '../canvas/camera.js';
import { attachHand } from '../tools/hand.js';
import { makeToolbar } from './toolbar.js';
import { makeZoom, makeBackToContent } from './zoom.js';
import { openMembers } from './members.js';
import { openRename } from './newboard.js';
import { banner } from './notices.js';

// Errors that close the board and go back to the list.
export const LEAVE_CODES = new Set(['not_member', 'board_in_trash', 'identity_mismatch', 'not_found']);

// The box of an element, or null if it has none yet (arrows come in step 5).
export function boxOf(el) {
  const { x, y, w, h: hh } = el;
  return [x, y, w, hh].every(Number.isFinite) && w > 0 && hh > 0 ? { x, y, w, h: hh } : null;
}

export function openBoard({ view, api, t, lang, boardId, savedCamera, onCamera, onLeave, onRenamed }) {
  let alive = true;
  let tokens = readTokens();
  const grid = new SpatialGrid();
  let touched = !!savedCamera;
  let board = { id: boardId, name: '' };
  let role = null;
  const cleanups = [];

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

  const canvas = makeView(area, {
    label: t('board.canvas'),
    drawScene: (ctx, cam, w, hh) => drawScene(ctx, cam, w, hh, tokens),
  });
  cleanups.push(() => canvas.destroy());
  cleanups.push(watchTheme(() => { tokens = readTokens(); canvas.markScene(); }));

  const toolbar = makeToolbar({ t, role: 'viewer', onTool: () => hand.update() });
  toolbar.setDisabled(true);
  const hand = attachHand(canvas, area, { tool: () => toolbar.tool() });
  cleanups.push(() => hand.destroy());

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
    if (e.shiftKey && e.code === 'Digit1' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      fitAll(true);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { toolbar.setTool('hand'); hand.update(); return; }
    const tool = e.key.length === 1 ? toolbar.keyFor(e.key) : null;
    if (tool) { e.preventDefault(); toolbar.setTool(tool); hand.update(); }
  });

  // pizarra-frontend.md, section 15: the board menu (rename for the owner and
  // the admin, members for everyone); "View only" for viewers.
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
    topEnd.replaceChildren(membersButton);
    notices.replaceChildren(...(role === 'viewer' ? [banner(t('board.viewOnly'))] : []));
  }

  function rename() {
    openRename({ t, api, board, onRenamed: (b) => { board = { ...board, name: b.name }; renderChrome(); onRenamed?.(b); } });
  }
  function members() {
    // My role changed (I handed the board over, or lost it): load the board
    // again, which re-reads the role and redraws the chrome.
    openMembers({ t, api, board, role, onLeave: (err) => leave(err), onRoleChanged: () => { if (alive) load(); } });
  }

  function leave(err) {
    if (!alive) return;
    onLeave(err);
  }

  function showFailure(err) {
    loading.replaceChildren(h('div', { className: 'board-failure' },
      h('p', {}, t(err.code === 'offline' ? 'error.offline' : 'error.internal')),
      h('button', { type: 'button', className: 'pana-button pana-button--secondary', onClick: () => { loading.replaceChildren(spinner(t('common.loading'))); load(); } },
        t('common.retry'))));
  }

  // pizarra-frontend.md, section 8: page by page, drawn as they arrive. The
  // catch-up pull after the last page comes with the sync loop in step 3.
  let cameraSet = false; // a reload (after a role change) keeps the current view
  let loadRun = 0;       // only the newest load() may touch the board
  async function load() {
    const run = ++loadRun;
    grid.clear();
    if (loading.hidden) {
      loading.replaceChildren(spinner(t('common.loading')));
      loading.hidden = false;
    }
    let cursor = '';
    let first = true;
    try {
      do {
        const page = await api.getBoard(boardId, cursor);
        if (!alive || run !== loadRun) return;
        if (first) {
          role = page.role;
          board = { id: boardId, name: page.board.name };
          renderChrome();
          const tb = makeToolbar({ t, role, onTool: () => hand.update() });
          toolbar.el.replaceWith(tb.el);
          Object.assign(toolbar, tb);
          toolbar.setDisabled(true);
        }
        for (const el of page.elements) {
          const box = boxOf(el);
          if (box) grid.set(el.id, box);
        }
        if (first) {
          if (!cameraSet) canvas.setCamera(savedCamera || fit([...grid.boxes.values()], canvas.width, canvas.height));
          cameraSet = true;
          first = false;
        }
        cursor = page.next_cursor || '';
      } while (cursor);
    } catch (err) {
      if (!alive || run !== loadRun) return;
      if (LEAVE_CODES.has(err.code)) { leave(err); return; }
      showFailure(err);
      return;
    }
    if (!touched) canvas.setCamera(fit([...grid.boxes.values()], canvas.width, canvas.height));
    else canvas.setCamera(canvas.camera);
    loading.hidden = true;
    toolbar.setDisabled(false);
    area.focus({ preventScroll: true });
  }
  load();

  return {
    destroy() {
      alive = false;
      for (const fn of cleanups.reverse()) fn();
    },
  };
}
