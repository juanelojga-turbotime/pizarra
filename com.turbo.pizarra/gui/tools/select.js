// Selecting, moving, nudging, resizing and deleting (whiteboard-frontend.md,
// section 10), and the clicks and drags of the sticky, text and shape tools.
// Click, Shift-click, a box, or Ctrl/Cmd+A selects; elements someone else
// holds, or that are locked, are skipped. Dragging sends one `set` of x and y
// on release. Arrow keys nudge by 1 screen pixel, Shift for 10. A sticky's one
// handle switches its two widths; a shape resizes from its corners and sides
// (Shift keeps its proportions), a text box from its two sides. An arrow is hit
// near its line or on its label; a selected arrow's two end handles drag its
// ends, and the arrow tool's drag draws a new arrow (tools/arrow.js). A section
// is hit on its border or its name only; dragging or nudging it carries what
// is inside its frame (tools/section.js), and a double-click renames it.
// Ctrl/Cmd+Shift+L locks or unlocks the selection (step 6). Alt-drag drags out
// a copy (step 8): Alt is read when the drag starts, the originals stay, a
// see-through copy follows the pointer, Escape drops it (issue #178). Alt while
// resizing a shape or section grows it from its centre (issue #178). Only the
// quick-add plus of the side nearest the pointer shows and takes a click.
import { HANDLE_PX, NUDGE_PX, NUDGE_BIG_PX, MAX_SELECT, ARROW_MIN_PX, NUDGE_JOIN_MS, SNAP_PX, SNAP_TOUCH_PX, SNAP_STICK_PX } from '../limits.js';
import { snapMove, snapResize, resizeGuides, dragOffset } from '../canvas/snap.js';
import { toBoard, toScreen } from '../canvas/camera.js';
import { byZ, drawOrder } from '../canvas/scene.js';
import { PLUS_TYPES } from './sticky.js';
import { handlePoint, nearPluses, nearestSide, plusHit, resizeHandles, handleScreen } from '../canvas/overlay.js';
import { isShape } from '../canvas/draw/frame.js';
import { onBorder } from '../canvas/draw/section.js';
import { endFields } from './arrow.js';

// Tools that place an element with a click or a drag.
const PLACERS = new Set(['text', 'rect', 'ellipse', 'diamond', 'section', 'table']);

const DRAG_PX = 3;

const CURSORS = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };

// The top element at board point (bx, by), in drawing order, so anything on a
// section wins over it. near(arrow, bx, by, tol) answers whether the point is
// on an arrow; without it, arrows are never hit. `reach` (board units) is how
// far from its line an arrow can be hit, so the grid is searched that much
// wider: a level arrow's box is no taller than its line. A section is hit only
// within max(tol, reach) of its border, or on its name: `sections` gives
// { list() -> the live sections, nameBox(el) -> its name's box }, since the
// name sits outside the frame the grid knows.
export function hitTest(store, grid, bx, by, tol, near = null, reach = 0, sections = null) {
  const r = Math.max(tol, reach);
  const ids = grid.query({ x: bx - r, y: by - r, w: 2 * r, h: 2 * r });
  const els = [...ids].map((id) => store.get(id)).filter(Boolean).sort(drawOrder).reverse();
  const hit = els.find((el) => (el.type === 'arrow'
    ? !!near && near(el, bx, by, tol)
    : el.type === 'section' ? onBorder(el, bx, by, r)
      : bx >= el.x - tol && bx <= el.x + el.w + tol && by >= el.y - tol && by <= el.y + el.h + tol)) || null;
  if (hit && hit.type !== 'section') return hit;
  if (!sections) return hit;
  // A name above a section, or the hit border: the top section wins.
  const named = [...sections.list()].filter((el) => {
    const b = sections.nameBox(el);
    return b && bx >= b.x && bx <= b.x + b.w && by >= b.y && by <= b.y + b.h;
  });
  return [...named, ...(hit ? [hit] : [])].sort(byZ).pop() || null;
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
    if (!s || !PLUS_TYPES.has(s.type) || b.held.has(s.id)) return null;
    // Only the plus of the side nearest the pointer, the one the overlay draws.
    const side = plusHit(s, b.view.camera, sx, sy);
    return side ? { el: s, side } : null;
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
    if (!s || s.locked || (!isShape(s) && s.type !== 'text' && s.type !== 'section')) return null;
    for (const hd of resizeHandles(s, b.drawnBox(s))) {
      const [hx, hy] = handleScreen(b.view.camera, s, hd);
      if (Math.abs(hx - sx) <= HANDLE_PX + 2 && Math.abs(hy - sy) <= HANDLE_PX + 2) return { el: s, key: hd.key };
    }
    return null;
  }

  // An end handle of the one selected arrow under the pointer: {el, end}.
  function arrowEndAt(sx, sy) {
    if (!b.canEdit() || b.selection.size !== 1) return null;
    const s = b.store.get([...b.selection][0]);
    if (!s || s.type !== 'arrow' || s.locked) return null;
    const geo = b.arrowGeo(s);
    if (!geo) return null;
    const ends = [['to', geo.points[geo.points.length - 1]], ['from', geo.points[0]]];
    for (const [end, p] of ends) {
      const [hx, hy] = toScreen(b.view.camera, ...p);
      if (Math.hypot(hx - sx, hy - sy) <= HANDLE_PX + 3) return { el: s, end };
    }
    return null;
  }

  function capture(e) {
    e.preventDefault();
    b.area.focus({ preventScroll: true });
    try { el.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
  }

  function down(e) {
    if (e.button !== 0 || b.isSpace()) return;
    const tool = b.tool();
    const [sx, sy] = point(e);
    const [bx, by] = toBoard(b.view.camera, sx, sy);
    if (tool === 'arrow' && b.canEdit()) {
      capture(e);
      press = { id: e.pointerId, sx, sy, bx, by, arrow: b.endAt(bx, by, null), moved: false };
      return;
    }
    const end = tool === 'select' ? arrowEndAt(sx, sy) : null;
    if (end) {
      capture(e);
      press = { id: e.pointerId, sx, sy, bx, by, end, moved: false };
      return;
    }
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
    if (plus) {
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
      press = { id: e.pointerId, sx, sy, bx, by, plus, moved: false };
      return;
    }
    // Not on a plus: no Quick-add preview stays up during what follows.
    b.setPlusHover(null);
    const handle = onHandle(sx, sy);
    if (handle) { e.preventDefault(); b.setWidth(handle, !handle.wide); return; }
    const hit = b.hit(bx, by, HANDLE_PX / b.view.camera.zoom);
    // The sticky tool always adds, on top of whatever is under the pointer.
    if (tool === 'sticky' && b.canEdit()) { e.preventDefault(); b.place(bx, by); return; }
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
    if (!press && b.tool() === 'arrow') {
      // The anchor dots show on the element the arrow would start from.
      const target = b.endAt(...toBoard(b.view.camera, sx, sy), null);
      const next = target.id || null;
      if (next !== b.state.hover) { b.state.hover = next; b.markOverlay(); }
      return;
    }
    if (!press) {
      if (b.tool() !== 'select' && b.tool() !== 'sticky') return;
      const rz = b.tool() === 'select' ? resizeAt(sx, sy) : null;
      const onEnd = !rz && b.tool() === 'select' && arrowEndAt(sx, sy);
      el.style.cursor = rz ? CURSORS[rz.key] : onEnd ? 'grab' : '';
      // Hover: the quick-add pluses stay while the pointer is on a plus, then on
      // an element, then anywhere the pluses reach around the hovered sticky.
      // A plus comes first: at low zoom it reaches over a neighbour sticky.
      const [bx, by] = toBoard(b.view.camera, sx, sy);
      let next = null;
      const onPlus = plusAt(sx, sy);
      b.setPlusHover(onPlus ? { id: onPlus.el.id, side: onPlus.side } : null);
      if (onPlus) next = b.state.hover;
      else {
        const hit = b.hit(bx, by, 0);
        const cur = b.state.hover && b.store.get(b.state.hover);
        // Inside the hovered sticky's reach only another sticky or shape takes
        // the hover: an arrow leaving it or the section around it does not,
        // or the pluses would vanish on the way to them.
        const keep = cur && PLUS_TYPES.has(cur.type) && nearPluses(cur, b.view.camera, sx, sy);
        // A shape drawn behind the sticky as its backdrop (a big rect framing a
        // group of stickies) encloses it: it must not take the hover either.
        const encloses = (o) => o.x <= cur.x && o.y <= cur.y && o.x + o.w >= cur.x + cur.w && o.y + o.h >= cur.y + cur.h;
        if (hit && (!keep || (PLUS_TYPES.has(hit.type) && !encloses(hit)))) next = hit.id;
        else if (keep) next = cur.id;
      }
      if (next !== b.state.hover) { b.state.hover = next; b.markOverlay(); }
      // Only the plus of the side nearest the pointer shows.
      const hv = next && b.store.get(next);
      b.setPlusSide(hv && PLUS_TYPES.has(hv.type) ? nearestSide(hv, b.view.camera, sx, sy) : null);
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
    if (press.plus) {
      const { el: src, side } = press.plus;
      // A small wobble while clicking is still a click: keep the preview
      // where it is until the pointer is really dragging away.
      if (!press.far && Math.hypot(sx - press.sx, sy - press.sy) < ARROW_MIN_PX) return;
      press.far = true;
      const to = b.endAt(bx, by, src.id);
      // The preview follows the pointer (or gives way to the element it would join).
      b.state.plus = { id: src.id, side, at: [bx, by] };
      b.state.arrow = { el: b.draftArrow({ id: src.id, anchor: side }, to.id ? to : { point: [bx, by] }), hover: to.id || null, anchor: to.anchor || null, isNew: true, fromPlus: true };
      b.markOverlay();
      return;
    }
    if (press.arrow) {
      const to = b.endAt(bx, by, press.arrow.id || null);
      b.state.arrow = { el: b.draftArrow(press.arrow, to), hover: to.id || null, anchor: to.anchor || null, isNew: true };
      b.markOverlay();
      return;
    }
    if (press.end) {
      const { el: a, end } = press.end;
      const other = a[`${end === 'from' ? 'to' : 'from'}_id`];
      const to = b.endAt(bx, by, other);
      b.state.arrow = { el: { ...a, ...endFields(end, to) }, hover: to.id || null, anchor: to.anchor || null, isNew: false };
      b.markScene();
      b.markOverlay();
      return;
    }
    if (press.resize) {
      const { el: r, key } = press.resize;
      const dx = bx - press.bx;
      const dy = by - press.by;
      // Alt is read on every move: let go of it and the opposite edge stays put again.
      let next = b.resized(r, key, press.box, dx, dy, e.shiftKey, e.altKey);
      let guides = null;
      // The dragged edges snap to nearby edges and sizes (Ctrl/Cmd: off; not with
      // Shift or Alt, which already decide where the other edges go).
      if (!(e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && b.snapTargets) {
        if (!press.snapCands) press.snapCands = b.snapTargets(new Set([r.id]))?.cands || [];
        const edges = { x: key.includes('w') ? 'start' : key.includes('e') ? 'end' : null, y: key.includes('n') ? 'start' : key.includes('s') ? 'end' : null };
        if (r.type === 'text') edges.y = null;
        const s = snapResize({ x: next.x, y: next.y, w: next.w, h: next.h }, press.snapCands, snapTol(e), edges, press.snapKeep, SNAP_STICK_PX / b.view.camera.zoom);
        press.snapKeep = s.keep;
        if (s.dx || s.dy) next = b.resized(r, key, press.box, dx + s.dx, dy + s.dy, false, false);
        // Guides from where the element really ends up, not where the snap aimed.
        const shown = resizeGuides({ x: next.x, y: next.y, w: next.w, h: next.h }, press.snapCands, s.keep);
        guides = shown.length ? shown : null;
      } else press.snapKeep = null;
      b.state.resize = { el: next, guides };
      b.markScene();
      b.markOverlay();
      return;
    }
    if (press.hit && b.canEdit() && !press.hit.locked) {
      // What moves is fixed when the drag starts: a section takes what is
      // inside its frame at that moment. So is Alt (Option): held then, the
      // drag drags out a copy and the originals stay (issue #178).
      if (!press.carry) {
        press.carry = b.carried(b.selection); press.copy = e.altKey;
        // What it may line up with is read once, at the start (canvas/snap.js).
        // An Alt-drag copy may also line up with the originals, which stay.
        press.snap = b.snapTargets ? b.snapTargets(press.carry.ids, press.copy) : null;
      }
      let dx = bx - press.bx, dy = by - press.by, guides = null;
      // Ctrl/Cmd held: no snapping, read on every move.
      if (press.snap?.box && !(e.ctrlKey || e.metaKey)) {
        const { box } = press.snap;
        const s = snapMove({ x: box.x + dx, y: box.y + dy, w: box.w, h: box.h }, press.snap.cands, snapTol(e), press.snapKeep, SNAP_STICK_PX / b.view.camera.zoom);
        const d = dragOffset([dx, dy], s, press.copy);
        press.snapKeep = d.keep;
        dx = d.dx; dy = d.dy;
        guides = d.guides.length ? d.guides : null;
      } else press.snapKeep = null;
      b.state.drag = { ...press.carry, dx, dy, copy: press.copy, guides };
      b.markScene();
    } else if (press.hit && b.canEdit()) {
      // A locked element stays put: say why, once per drag (issue #45).
      if (!press.saidLocked) { press.saidLocked = true; b.say?.('lock.cannotMove'); }
    } else if (!press.hit) {
      const box = { x: Math.min(bx, press.bx), y: Math.min(by, press.by), w: Math.abs(bx - press.bx), h: Math.abs(by - press.by) };
      b.state.box = box;
      // Inside means the whole drawn box (for an arrow, its route) is inside.
      const inside = [...b.grid.query(box)].map((id) => [b.store.get(id), b.grid.boxes.get(id)])
        .filter(([x, g]) => x && g && !x.locked && !b.held.has(x.id) && g.x >= box.x && g.y >= box.y && g.x + g.w <= box.x + box.w && g.y + g.h <= box.y + box.h)
        .map(([x]) => x.id);
      b.setSelection(new Set([...press.base, ...inside]), true);
    }
    b.markOverlay();
  }

  // Snap distance in board units: the same few screen pixels at every zoom.
  function snapTol(e) {
    return (e.pointerType === 'touch' ? SNAP_TOUCH_PX : SNAP_PX) / b.view.camera.zoom;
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
    if (p.plus) {
      const a = b.state.arrow;
      b.state.arrow = null;
      const [sx, sy] = point(e);
      const { el: src, side } = p.plus;
      if (!p.far) b.quickAdd(src, side);
      else if (a && a.hover) b.quickLink(src, side, a.hover);
      else b.quickAdd(src, side, toBoard(b.view.camera, sx, sy));
      b.markScene();
      b.markOverlay();
      return;
    }
    if (p.arrow || p.end) {
      const a = b.state.arrow;
      b.state.arrow = null;
      const [sx, sy] = point(e);
      const far = Math.hypot(sx - p.sx, sy - p.sy) >= ARROW_MIN_PX;
      if (a && p.moved && (p.end || far)) b.finishArrow(a.el, a.isNew);
      b.markScene();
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
      const { ids, ends, dx, dy, copy } = b.state.drag;
      b.state.drag = null;
      // What was dragged lands on top of what it was dropped on, and stays there.
      const zs = (dx || dy) && !copy && b.frontZ ? b.frontZ(ids) : new Map();
      const changes = [...ids].map((id) => b.store.get(id)).filter(Boolean)
        .map((x) => ({ op: 'set', id: x.id, fields: { ...b.moved(x, dx, dy, true, ends.get(x.id)), ...(zs.has(x.id) ? { z: zs.get(x.id) } : {}) } }))
        .filter((c) => Object.keys(c.fields).length);
      // Alt-drag drags out a copy: the originals stay, and the copy is created
      // at the drop point the way Duplicate does it (one change set, one undo
      // step), and becomes the selection.
      if ((dx || dy) && copy && b.duplicate) b.duplicate(dx, dy, new Set(ids));
      else if (!copy && changes.length && (dx || dy)) b.apply(changes);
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
    b.state.arrow = null;
    b.setPlusHover(null);
    b.markScene();
    b.markOverlay();
  }

  function leave() {
    if (!press) b.setPlusHover(null);
    if (b.state.hover && !press) { b.state.hover = null; b.markOverlay(); }
  }

  function dblclick(e) {
    if (b.tool() !== 'select' || !b.canEdit()) return;
    const [sx, sy] = point(e);
    const [bx, by] = toBoard(b.view.camera, sx, sy);
    const hit = b.hit(bx, by, 0);
    if (!hit || b.held.has(hit.id) || hit.locked) return;
    if (hit.type === 'section') b.rename(hit.id); else b.edit(hit.id);
  }

  function contextmenu(e) {
    e.preventDefault();
    const [sx, sy] = point(e);
    const [bx, by] = toBoard(b.view.camera, sx, sy);
    const hit = b.hit(bx, by, 0);
    if (!hit) { b.emptyMenu?.(e.clientX, e.clientY, bx, by); return; }
    if (b.held.has(hit.id)) return;
    if (!b.selection.has(hit.id)) b.setSelection(new Set([hit.id]));
    b.contextMenu(e.clientX, e.clientY);
  }

  // Keys on the board area. Answers true when it used the key.
  function key(e) {
    // Escape during an Alt-drag drops the copy: nothing is created or sent.
    // Before the Alt test below: Alt is usually still held.
    if (e.key === 'Escape' && press && b.state.drag && b.state.drag.copy) {
      press = null;
      b.state.drag = null;
      b.markScene();
      b.markOverlay();
      return true;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'l') {
      if (b.canEdit() && b.selection.size) b.toggleLock();
      return true;
    }
    if (mod && e.key.toLowerCase() === 'a' && !e.altKey) {
      const all = [...b.store.all()].filter((x) => !x.locked && !b.held.has(x.id)).sort(byZ).slice(0, MAX_SELECT + 1);
      b.setSelection(new Set(all.map((x) => x.id)));
      return true;
    }
    if (mod || e.altKey) return false;
    if (e.key === 'Escape' && b.selection.size) { b.setSelection(new Set()); return true; }
    if (!b.canEdit() || !b.selection.size) return false;
    if (e.key === 'Delete' || e.key === 'Backspace') { b.deleteSelection(); return true; }
    if (e.key === 'Enter' && b.selection.size === 1) {
      const one = b.store.get([...b.selection][0]);
      if (one && one.type === 'section') b.rename(one.id); else if (one) b.edit(one.id);
      return true;
    }
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (dir) {
      const step = (e.shiftKey ? NUDGE_BIG_PX : NUDGE_PX) / b.view.camera.zoom;
      const { ids, ends } = b.carried(b.selection);
      const changes = [...ids].map((id) => b.store.get(id)).filter(Boolean)
        .map((x) => ({ op: 'set', id: x.id, fields: b.moved(x, dir[0] * step, dir[1] * step, false, ends.get(x.id)) }))
        .filter((c) => Object.keys(c.fields).length);
      // Nudges in a row are one undo step.
      if (changes.length) b.apply(changes, { group: `nudge:${[...ids].sort().join()}`, within: NUDGE_JOIN_MS });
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
