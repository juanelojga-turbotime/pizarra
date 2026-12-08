// Selecting, moving, nudging, resizing and deleting (pizarra-frontend.md,
// section 10), and the clicks and drags of the sticky, text and shape tools.
// Click, Shift-click, a box, or Ctrl/Cmd+A selects; elements someone else
// holds, or that are locked, are skipped. Dragging sends one `set` of x and y
// on release. Arrow keys nudge by 1 screen pixel, Shift for 10. A sticky's one
// handle switches its two widths; a shape resizes from its corners and sides
// (Shift keeps its proportions), a text box from its two sides.
import { HANDLE_PX, NUDGE_PX, NUDGE_BIG_PX, MAX_SELECT } from '../limits.js';
import { toBoard, toScreen } from '../canvas/camera.js';
import { byZ } from '../canvas/scene.js';
import { plusPoints, handlePoint, nearPluses, PLUS_R, sides, resizeHandles } from '../canvas/overlay.js';
import { isShape } from '../canvas/draw/frame.js';

// Tools that place an element with a click or a drag.
const PLACERS = new Set(['text', 'rect', 'ellipse', 'diamond']);

const DRAG_PX = 3;

const CURSORS = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };

export function hitTest(store, grid, bx, by, tol) {
  const ids = grid.query({ x: bx - tol, y: by - tol, w: 2 * tol, h: 2 * tol });
  const els = [...ids].map((id) => store.get(id)).filter(Boolean).sort(byZ).reverse();
  return els.find((el) => bx >= el.x - tol && bx <= el.x + el.w + tol && by >= el.y - tol && by <= el.y + el.h + tol) || null;
}

export function attachSelect(b) {
  const el = b.view.overlay;
  let press = null;

  function point(e) {
    const r = el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  function plusAt(sx, sy) {
    // Only where the overlay draws them: never while an editor is open.
    if (!b.showPlus() || !b.state.hover) return null;
    const s = b.store.get(b.state.hover);
    if (!s || s.type !== 'sticky' || b.held.has(s.id)) return null;
    const pts = plusPoints(s, b.view.camera.zoom);
    for (const side of sides) {
      const [px, py] = toScreen(b.view.camera, ...pts[side]);
      if (Math.hypot(px - sx, py - sy) <= PLUS_R + 2) return { el: s, side };
    }
    return null;
  }

  function onHandle(sx, sy) {
    if (!b.canEdit() || b.selection.size !== 1) return null;
    const s = b.store.get([...b.selection][0]);
    if (!s || s.type !== 'sticky' || s.locked) return null;
    const [hx, hy] = toScreen(b.view.camera, ...handlePoint(s));
    return Math.hypot(hx - sx, hy - sy) <= HANDLE_PX + 3 ? s : null;
  }

  // A resize handle of the one selected shape or text box under the pointer.
  function resizeAt(sx, sy) {
    if (!b.canEdit() || b.selection.size !== 1) return null;
    const s = b.store.get([...b.selection][0]);
    if (!s || s.locked || (!isShape(s) && s.type !== 'text')) return null;
    for (const hd of resizeHandles(s, b.drawnBox(s))) {
      const [hx, hy] = toScreen(b.view.camera, hd.x, hd.y);
      if (Math.abs(hx - sx) <= HANDLE_PX + 2 && Math.abs(hy - sy) <= HANDLE_PX + 2) return { el: s, key: hd.key };
    }
    return null;
  }

  function down(e) {
    if (e.button !== 0 || b.isSpace()) return;
    const tool = b.tool();
    const [sx, sy] = point(e);
    const [bx, by] = toBoard(b.view.camera, sx, sy);
    if (PLACERS.has(tool) && b.canEdit()) {
      e.preventDefault();
      b.area.focus({ preventScroll: true });
      try { el.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
      press = { id: e.pointerId, sx, sy, bx, by, place: tool, moved: false };
      return;
    }
    if (tool !== 'select' && tool !== 'sticky') return;
    const rz = tool === 'select' ? resizeAt(sx, sy) : null;
    if (rz) {
      e.preventDefault();
      b.area.focus({ preventScroll: true });
      try { el.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
      press = { id: e.pointerId, sx, sy, bx, by, resize: rz, box: b.drawnBox(rz.el), moved: false };
      return;
    }
    // Look for a plus before taking focus: the focus closes an open editor,
    // and a plus hidden under it must not become clickable on the way.
    const plus = plusAt(sx, sy);
    b.area.focus({ preventScroll: true });
    if (plus) { e.preventDefault(); b.quickAdd(plus.el, plus.side); return; }
    const handle = onHandle(sx, sy);
    if (handle) { e.preventDefault(); b.setWidth(handle, !handle.wide); return; }
    const hit = hitTest(b.store, b.grid, bx, by, HANDLE_PX / b.view.camera.zoom);
    if (tool === 'sticky' && !hit) { e.preventDefault(); b.place(bx, by); return; }
    if (hit && b.held.has(hit.id)) { e.preventDefault(); b.showHeld(hit.id); return; }
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
    let sel = new Set(b.selection);
    if (hit) {
      if (e.shiftKey) {
        if (sel.has(hit.id)) sel.delete(hit.id); else sel.add(hit.id);
      } else if (!sel.has(hit.id)) sel = new Set([hit.id]);
    } else if (!e.shiftKey) sel = new Set();
    b.setSelection(sel);
    press = { id: e.pointerId, sx, sy, bx, by, hit, moved: false, base: new Set(sel) };
  }

  function move(e) {
    const [sx, sy] = point(e);
    if (!press) {
      if (b.tool() !== 'select' && b.tool() !== 'sticky') return;
      const rz = b.tool() === 'select' ? resizeAt(sx, sy) : null;
      el.style.cursor = rz ? CURSORS[rz.key] : (b.tool() === 'sticky' ? 'crosshair' : '');
      // Hover: the quick-add pluses stay while the pointer is on a plus, then on
      // an element, then anywhere the pluses reach around the hovered sticky.
      // A plus comes first: at low zoom it reaches over a neighbour sticky.
      const [bx, by] = toBoard(b.view.camera, sx, sy);
      let next = null;
      if (plusAt(sx, sy)) next = b.state.hover;
      else {
        const hit = hitTest(b.store, b.grid, bx, by, 0);
        const cur = b.state.hover && b.store.get(b.state.hover);
        if (hit) next = hit.id;
        else if (cur && cur.type === 'sticky' && nearPluses(cur, b.view.camera, sx, sy)) next = cur.id;
      }
      if (next !== b.state.hover) { b.state.hover = next; b.markOverlay(); }
      return;
    }
    if (e.pointerId !== press.id) return;
    if (!press.moved && Math.hypot(sx - press.sx, sy - press.sy) < DRAG_PX) return;
    press.moved = true;
    const [bx, by] = toBoard(b.view.camera, sx, sy);
    if (press.place) {
      b.state.create = { tool: press.place, x0: press.bx, y0: press.by, x1: bx, y1: by, square: e.shiftKey };
      b.markOverlay();
      return;
    }
    if (press.resize) {
      const { el: r, key } = press.resize;
      const dx = bx - press.bx;
      const dy = by - press.by;
      b.state.resize = { el: b.resized(r, key, press.box, dx, dy, e.shiftKey) };
      b.markScene();
      b.markOverlay();
      return;
    }
    if (press.hit && b.canEdit() && !press.hit.locked) {
      const ids = new Set([...b.selection].filter((id) => { const x = b.store.get(id); return x && !x.locked; }));
      b.state.drag = { ids, dx: bx - press.bx, dy: by - press.by };
      b.markScene();
    } else if (!press.hit) {
      const box = { x: Math.min(bx, press.bx), y: Math.min(by, press.by), w: Math.abs(bx - press.bx), h: Math.abs(by - press.by) };
      b.state.box = box;
      const inside = [...b.grid.query(box)].map((id) => b.store.get(id))
        .filter((x) => x && !x.locked && !b.held.has(x.id) && x.x >= box.x && x.y >= box.y && x.x + x.w <= box.x + box.w && x.y + x.h <= box.y + box.h)
        .map((x) => x.id);
      b.setSelection(new Set([...press.base, ...inside]), true);
    }
    b.markOverlay();
  }

  function up(e) {
    if (!press || e.pointerId !== press.id) return;
    const p = press;
    press = null;
    if (p.place) {
      const c = b.state.create;
      b.state.create = null;
      b.placeAt(p.place, p.bx, p.by, c && p.moved ? c : null);
      b.markOverlay();
      return;
    }
    if (p.resize) {
      const r = b.state.resize;
      b.state.resize = null;
      if (r && p.moved) {
        const x = r.el;
        const fields = { x: x.x, y: x.y, w: x.w, h: x.h };
        if (x.type === 'text') fields.fixed_width = true;
        b.apply([{ op: 'set', id: x.id, fields }]);
      }
      b.markScene();
      b.markOverlay();
      return;
    }
    if (b.state.drag) {
      const { ids, dx, dy } = b.state.drag;
      b.state.drag = null;
      const changes = [...ids].map((id) => b.store.get(id)).filter(Boolean)
        .map((x) => ({ op: 'set', id: x.id, fields: { x: Math.round(x.x + dx), y: Math.round(x.y + dy) } }));
      if (changes.length && (dx || dy)) b.apply(changes);
      b.markScene();
    } else if (b.state.box) {
      b.state.box = null;
      b.setSelection(b.selection); // cap and send the final selection
    }
    b.markOverlay();
  }

  function cancel() {
    press = null;
    b.state.drag = null;
    b.state.box = null;
    b.state.create = null;
    b.state.resize = null;
    b.markScene();
    b.markOverlay();
  }

  function leave() {
    if (b.state.hover && !press) { b.state.hover = null; b.markOverlay(); }
  }

  function dblclick(e) {
    if (b.tool() !== 'select' || !b.canEdit()) return;
    const [sx, sy] = point(e);
    const [bx, by] = toBoard(b.view.camera, sx, sy);
    const hit = hitTest(b.store, b.grid, bx, by, 0);
    if (hit && !b.held.has(hit.id) && !hit.locked) b.edit(hit.id);
  }

  function contextmenu(e) {
    e.preventDefault();
    const [sx, sy] = point(e);
    const [bx, by] = toBoard(b.view.camera, sx, sy);
    const hit = hitTest(b.store, b.grid, bx, by, 0);
    if (!hit || b.held.has(hit.id)) return;
    if (!b.selection.has(hit.id)) b.setSelection(new Set([hit.id]));
    b.contextMenu(e.clientX, e.clientY);
  }

  // Keys on the board area. Answers true when it used the key.
  function key(e) {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'a' && !e.altKey) {
      const all = [...b.store.all()].filter((x) => !x.locked && !b.held.has(x.id)).sort(byZ).slice(0, MAX_SELECT + 1);
      b.setSelection(new Set(all.map((x) => x.id)));
      return true;
    }
    if (mod || e.altKey) return false;
    if (e.key === 'Escape' && b.selection.size) { b.setSelection(new Set()); return true; }
    if (!b.canEdit() || !b.selection.size) return false;
    if (e.key === 'Delete' || e.key === 'Backspace') { b.deleteSelection(); return true; }
    if (e.key === 'Enter' && b.selection.size === 1) { b.edit([...b.selection][0]); return true; }
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (dir) {
      const step = (e.shiftKey ? NUDGE_BIG_PX : NUDGE_PX) / b.view.camera.zoom;
      const changes = [...b.selection].map((id) => b.store.get(id)).filter((x) => x && !x.locked)
        .map((x) => ({ op: 'set', id: x.id, fields: { x: x.x + dir[0] * step, y: x.y + dir[1] * step } }));
      if (changes.length) b.apply(changes);
      return true;
    }
    return false;
  }

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('pointerleave', leave);
  el.addEventListener('contextmenu', contextmenu);
  el.addEventListener('dblclick', dblclick);
  return {
    key,
    destroy() {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('contextmenu', contextmenu);
      el.removeEventListener('dblclick', dblclick);
    },
  };
}
