// Keeping the board's floating parts off what they could cover (issue #41;
// whiteboard-frontend.md, section 15, "What floats over the board").
// - Toasts rise above the bottom bar: the bar's height goes into
//   --board-toast-lift on <body>, which app.css adds to the toast region.
// - A header or bottom-bar control with a selection handle under it fades and
//   lets clicks through (class board-yield), so the handle can be grabbed. It
//   comes back as soon as the handle moves away or the selection changes.

// How far around a handle a control still counts as covering it, in pixels.
export const HANDLE_CLEARANCE = 10;

// Whether a screen rect { left, top, right, bottom } is within `pad` of any point.
export function covers(rect, points, pad = HANDLE_CLEARANCE) {
  return points.some((p) => p.x >= rect.left - pad && p.x <= rect.right + pad && p.y >= rect.top - pad && p.y <= rect.bottom + pad);
}

// The controls that may yield: the board's title, the header's end, the tools,
// and each part of the bottom bar.
const CONTROLS = '.board-title, .board-top__end > *, .board-tools > *, .board-bottom__row > :not(span):not(.board-tools), .board-bottom > :not(.board-bottom__row)';

// root: the .board element; bottom: the .board-bottom bar; surface: the element
// the handle points are measured from (the overlay canvas).
export function makeClearance({ root, bottom, surface }) {
  const body = document.body;
  const lift = () => body.style.setProperty('--board-toast-lift', `${Math.ceil(bottom.offsetHeight)}px`);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(lift) : null;
  ro?.observe(bottom);
  lift();

  let yielded = new Set();
  let lastKey = '';
  return {
    // Handle points in the surface's pixels. Cheap when nothing changed.
    update(points) {
      const key = points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ');
      if (key === lastKey) return;
      lastKey = key;
      const next = new Set();
      if (points.length) {
        const r = surface.getBoundingClientRect();
        const abs = points.map((p) => ({ x: p.x + r.left, y: p.y + r.top }));
        for (const el of root.querySelectorAll(CONTROLS)) {
          if (el.hidden || !el.offsetParent) continue;
          // A yielded control keeps its place, so its rect is still right.
          if (covers(el.getBoundingClientRect(), abs)) next.add(el);
        }
      }
      for (const el of yielded) if (!next.has(el)) el.classList.remove('board-yield');
      for (const el of next) el.classList.add('board-yield');
      yielded = next;
    },
    destroy() {
      ro?.disconnect();
      body.style.removeProperty('--board-toast-lift');
      for (const el of yielded) el.classList.remove('board-yield');
    },
  };
}
