// Moving the view (pizarra-frontend.md, section 10, "Pointer"): drag with the
// hand tool, Space plus drag from any tool, the middle button, the wheel
// (Shift for sideways), and Ctrl or Cmd plus the wheel (or a pinch) to zoom.
import { panBy, wheel } from '../canvas/camera.js';

export function attachHand(view, keyTarget, { tool }) {
  const el = view.overlay;
  let space = false;
  let drag = null;

  function cursor() {
    el.style.cursor = drag ? 'grabbing' : (space || tool() === 'hand') ? 'grab' : '';
  }

  function down(e) {
    const pan = tool() === 'hand' || space || e.button === 1;
    if (!pan || (e.button !== 0 && e.button !== 1)) return;
    e.preventDefault();
    keyTarget.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    cursor();
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (dx || dy) view.setCamera(panBy(view.camera, dx, dy), true);
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    cursor();
  }
  function onWheel(e) {
    e.preventDefault();
    const rect = el.getBoundingClientRect();
    view.setCamera(wheel(view.camera, e, e.clientX - rect.left, e.clientY - rect.top), true);
  }
  function keydown(e) {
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
