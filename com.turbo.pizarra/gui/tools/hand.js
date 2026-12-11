// Moving the view (whiteboard-frontend.md, section 10, "Pointer"): drag with the
// hand tool, Space plus drag from any tool, the middle button, the wheel
// (Shift for sideways), and Ctrl or Cmd plus the wheel (or a pinch) to zoom.
// On a touch screen, a second finger during a pan pinches: the view zooms
// and pans with both fingers (step 12, for the phone view).
import { panBy, wheel, pinch } from '../canvas/camera.js';

// cursorOverride() -> a CSS cursor, or null: voting mode's pointer (#169)
// replaces the hand's open hand, but a pan still shows the closed one.
export function attachHand(view, keyTarget, { tool, cursorOverride = () => null }) {
  const el = view.overlay;
  let space = false;
  let drag = null;
  const touches = new Map(); // pointer id -> [x, y], fingers down while panning

  function cursor() {
    const over = drag || space ? null : cursorOverride();
    el.style.cursor = drag ? 'grabbing' : over !== null ? over : (space || tool() === 'hand') ? 'grab' : '';
  }

  // A pointer the browser no longer knows (or a synthetic one) cannot be
  // captured; the pan still works without it.
  function capture(e) {
    try { el.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  }
  function point(e) {
    const r = el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  function down(e) {
    if (e.pointerType === 'touch' && drag && touches.size === 1 && !touches.has(e.pointerId)) {
      // The second finger: from now on both move the view.
      e.preventDefault();
      capture(e);
      touches.set(e.pointerId, point(e));
      return;
    }
    const pan = tool() === 'hand' || space || e.button === 1;
    if (!pan || (e.button !== 0 && e.button !== 1)) return;
    e.preventDefault();
    keyTarget.focus({ preventScroll: true });
    capture(e);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    touches.clear();
    if (e.pointerType === 'touch') touches.set(e.pointerId, point(e));
    cursor();
  }
  function move(e) {
    if (drag && touches.size === 2 && touches.has(e.pointerId)) {
      const [a, b] = [...touches.keys()];
      const before = [touches.get(a), touches.get(b)];
      touches.set(e.pointerId, point(e));
      view.setCamera(pinch(view.camera, before[0], before[1], touches.get(a), touches.get(b)), true);
      return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    if (touches.has(e.pointerId)) touches.set(e.pointerId, point(e));
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (dx || dy) view.setCamera(panBy(view.camera, dx, dy), true);
  }
  function up(e) {
    if (touches.has(e.pointerId)) {
      touches.delete(e.pointerId);
      if (drag && touches.size === 1) {
        // One finger left: it pans on from where it is.
        const [id] = touches.keys();
        const r = el.getBoundingClientRect();
        const [x, y] = touches.get(id);
        drag = { id, x: x + r.left, y: y + r.top };
        return;
      }
    }
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    touches.clear();
    cursor();
  }
  function onWheel(e) {
    e.preventDefault();
    const rect = el.getBoundingClientRect();
    view.setCamera(wheel(view.camera, e, e.clientX - rect.left, e.clientY - rect.top), true);
  }
  function keydown(e) {
    // Space on a button in the board's DOM layer (the options bar, the
    // formatting bar) presses that button, not the hand (spec #178, part C).
    if (e.target !== keyTarget && e.target.tagName === 'BUTTON') return;
    if (e.code === 'Space' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      space = true;
      cursor();
    }
  }
  function keyup(e) {
    if (e.code === 'Space') {
      space = false;
      cursor();
    }
  }
  function blur() {
    space = false;
    cursor();
  }

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', onWheel, { passive: false });
  keyTarget.addEventListener('keydown', keydown);
  keyTarget.addEventListener('keyup', keyup);
  keyTarget.addEventListener('blur', blur);
  cursor();

  return {
    update: cursor,
    isSpace: () => space,
    destroy() {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', onWheel);
      keyTarget.removeEventListener('keydown', keydown);
      keyTarget.removeEventListener('keyup', keyup);
      keyTarget.removeEventListener('blur', blur);
    },
  };
}
