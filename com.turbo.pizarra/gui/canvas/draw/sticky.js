// Drawing a sticky note (pizarra-frontend.md, section 9). The tint fills a small
// rounded square with a soft shadow; the text is Inter in the tint's "on" colour;
// the author's name sits small in the bottom corner. Below FAR_ZOOM, stickies are
// flat boxes with grey lines where the text is.
import {
  STICKY_W, STICKY_WIDE_W, STICKY_MIN_H, STICKY_PAD, STICKY_FONT, STICKY_LINE, AUTHOR_FONT, FAR_ZOOM,
} from '../../limits.js';
import { textOf } from '../../text/model.js';

export const RADIUS = 6;
export const LINE_H = STICKY_FONT * STICKY_LINE;
export const AUTHOR_H = AUTHOR_FONT * 2;

export const stickyWidth = (wide) => (wide ? STICKY_WIDE_W : STICKY_W);
export const textWidth = (w) => Math.max(1, w - 2 * STICKY_PAD);
export const fontOf = (tokens) => `${STICKY_FONT}px ${tokens.font}`;

// The height a sticky needs for its lines: it grows with its text, never below
// the square.
export function stickyHeight(lineCount, showAuthor) {
  return Math.max(STICKY_MIN_H, Math.ceil(2 * STICKY_PAD + lineCount * LINE_H + (showAuthor ? AUTHOR_H : 0)));
}

export function stickyLines(el, layout, tokens) {
  return layout.lines(el.id, textOf(el.text), textWidth(el.w), fontOf(tokens));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
}

// ctx is already in board units (scaled by the camera).
export function drawSticky(ctx, el, zoom, tokens, layout, { hideText = false, authorLabel } = {}) {
  const fill = tokens.tints[el.color] || tokens.tints.yellow;
  const ink = tokens.onTints[el.color] || tokens.text;
  if (zoom < FAR_ZOOM) {
    ctx.fillStyle = tokens.surface;
    ctx.fillRect(el.x, el.y, el.w, el.h);
    ctx.fillStyle = fill;
    ctx.fillRect(el.x, el.y, el.w, el.h);
    if (hideText) return;
    const lines = stickyLines(el, layout, tokens);
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.35;
    const lw = textWidth(el.w);
    lines.forEach((line, i) => {
      if (!line.trim()) return;
      const y = el.y + STICKY_PAD + i * LINE_H + LINE_H * 0.3;
      if (y + LINE_H * 0.4 > el.y + el.h - STICKY_PAD) return;
      const len = Math.min(lw, Math.max(8, line.length * STICKY_FONT * 0.5));
      ctx.fillRect(el.x + STICKY_PAD, y, len, LINE_H * 0.4);
    });
    ctx.globalAlpha = 1;
    return;
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.14)';
  ctx.shadowBlur = 10 * zoom;
  ctx.shadowOffsetY = 2 * zoom;
  ctx.fillStyle = tokens.surface;
  roundRect(ctx, el.x, el.y, el.w, el.h, RADIUS);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = fill;
  roundRect(ctx, el.x, el.y, el.w, el.h, RADIUS);
  ctx.fill();
  if (!hideText) {
    const lines = stickyLines(el, layout, tokens);
    ctx.fillStyle = ink;
    ctx.font = fontOf(tokens);
    ctx.textBaseline = 'top';
    const bottom = el.y + el.h - STICKY_PAD - (el.show_author ? AUTHOR_H : 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(el.x, el.y, el.w, el.h);
    ctx.clip();
    lines.forEach((line, i) => {
      const y = el.y + STICKY_PAD + i * LINE_H + (LINE_H - STICKY_FONT) / 2;
      if (y > bottom) return;
      ctx.fillText(line, el.x + STICKY_PAD, y);
    });
    ctx.restore();
  }
  if (el.show_author && authorLabel) {
    const name = authorLabel(el);
    if (name) {
      ctx.font = `${AUTHOR_FONT}px ${tokens.font}`;
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.7;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(name, el.x + STICKY_PAD, el.y + el.h - STICKY_PAD, textWidth(el.w));
      ctx.globalAlpha = 1;
    }
  }
}
