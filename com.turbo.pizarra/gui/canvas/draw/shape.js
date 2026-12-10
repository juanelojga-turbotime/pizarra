// Drawing a rectangle, ellipse or diamond (whiteboard-frontend.md, section 9). The
// tint fills it, or nothing for "No fill"; the outline takes its colour from the
// fill, or the strong border for "No fill". Its text is centred. When the text
// needs more room than the shape has, the shape is drawn taller.
import { FAR_ZOOM } from '../../limits.js';
import { shapeNeed } from './frame.js';
import { laidOut, paintText, paintFarLines } from './text.js';

export const RADIUS = 4;

// The height a shape is drawn at (and sent with its text): never less than its
// text needs.
export function shapeHeight(el, layout, tokens) {
  const { frame, laid } = laidOut(el, layout, tokens);
  return Math.max(el.h, shapeNeed(el.type, laid.lines.length * frame.lineH));
}

export function shapePath(ctx, type, x, y, w, h) {
  ctx.beginPath();
  if (type === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (type === 'diamond') {
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
  } else if (ctx.roundRect) ctx.roundRect(x, y, w, h, RADIUS);
  else ctx.rect(x, y, w, h);
}

export function shapeInk(el, tokens) {
  return el.fill !== 'none' && tokens.onTints[el.fill] ? tokens.onTints[el.fill] : tokens.text;
}

export function drawShape(ctx, el, zoom, tokens, layout, { hideText = false } = {}) {
  const h = shapeHeight(el, layout, tokens);
  const tint = el.fill !== 'none' ? tokens.tints[el.fill] : null;
  const ink = shapeInk(el, tokens);
  shapePath(ctx, el.type, el.x, el.y, el.w, h);
  if (tint) { ctx.fillStyle = tint; ctx.fill(); }
  ctx.strokeStyle = tint ? ink : tokens.borderStrong;
  // Relative to the caller's alpha, so a see-through preview stays see-through.
  const base = ctx.globalAlpha;
  ctx.globalAlpha = base * (tint ? 0.55 : 1);
  ctx.lineWidth = Math.max(1, 1.5 / Math.max(zoom, 0.5));
  ctx.stroke();
  ctx.globalAlpha = base;
  if (hideText) return;
  const { frame, laid } = laidOut(el, layout, tokens, h);
  if (zoom < FAR_ZOOM) { paintFarLines(ctx, frame, laid, ink); return; }
  ctx.save();
  shapePath(ctx, el.type, el.x, el.y, el.w, h);
  ctx.clip();
  paintText(ctx, frame, laid, ink);
  ctx.restore();
}
