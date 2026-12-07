// Draws the scene layer (pizarra-frontend.md, section 9): the board background,
// the dot grid, then the elements in view, in z order.
import { DOT_SPACING, DOT_MIN_PX } from '../limits.js';
import { viewRect } from './camera.js';
import { drawSticky } from './draw/sticky.js';

// The spacing of dots in board units at this zoom: every other dot is skipped
// while dots would be closer than DOT_MIN_PX on screen.
export function dotSpacing(zoom) {
  let s = DOT_SPACING;
  while (s * zoom < DOT_MIN_PX) s *= 2;
  return s;
}

export const byZ = (a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// world: { visible(rect) -> elements, skip: Set of ids drawn on the overlay,
//          editing: id whose text the editor shows, layout, authorLabel(el) }
export function drawScene(ctx, cam, width, height, tokens, world) {
  ctx.fillStyle = tokens.body;
  ctx.fillRect(0, 0, width, height);
  const s = dotSpacing(cam.zoom);
  const step = s * cam.zoom;
  const size = Math.max(1, Math.min(2, 1.5 * Math.sqrt(cam.zoom)));
  const startX = (Math.ceil(cam.x / s) * s - cam.x) * cam.zoom;
  const startY = (Math.ceil(cam.y / s) * s - cam.y) * cam.zoom;
  ctx.fillStyle = tokens.border;
  ctx.beginPath();
  for (let x = startX; x <= width; x += step) {
    for (let y = startY; y <= height; y += step) {
      ctx.rect(x - size / 2, y - size / 2, size, size);
    }
  }
  ctx.fill();
  if (!world) return;
  const els = world.visible(viewRect(cam, width, height)).sort(byZ);
  ctx.save();
  ctx.setTransform(ctx.getTransform().scale(cam.zoom, cam.zoom).translate(-cam.x, -cam.y));
  for (const el of els) {
    if (world.skip.has(el.id)) continue;
    if (el.type === 'sticky') {
      drawSticky(ctx, el, cam.zoom, tokens, world.layout,
        { hideText: el.id === world.editing, authorLabel: world.authorLabel });
    }
  }
  ctx.restore();
}
