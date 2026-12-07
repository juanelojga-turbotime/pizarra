// Draws the scene layer (pizarra-frontend.md, section 9). Step 2: the board
// background and the dot grid only. Elements are drawn from step 3.
import { DOT_SPACING, DOT_MIN_PX } from '../limits.js';

// The spacing of dots in board units at this zoom: every other dot is skipped
// while dots would be closer than DOT_MIN_PX on screen.
export function dotSpacing(zoom) {
  let s = DOT_SPACING;
  while (s * zoom < DOT_MIN_PX) s *= 2;
  return s;
}

export function drawScene(ctx, cam, width, height, tokens) {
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
}
