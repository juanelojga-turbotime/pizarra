// Drawing a sticky note (whiteboard-frontend.md, section 9). The tint fills a small
// rounded square with a soft shadow; the text is Inter in the tint's "on" colour;
// the author's name sits small in the bottom corner. Below FAR_ZOOM, stickies are
// flat boxes with grey lines where the text is.
import {
  STICKY_W, STICKY_WIDE_W, STICKY_MIN_H, STICKY_PAD, STICKY_FONT, STICKY_LINE, AUTHOR_FONT, FAR_ZOOM,
} from '../../limits.js';
import { laidOut, paintText, paintFarLines } from './text.js';
import { stronger, STICKY_DARK_STRENGTH } from '../tokens.js';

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

// The laid-out lines of a sticky's text.
export function stickyLines(el, layout, tokens) {
  return laidOut(el, layout, tokens).laid.lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
}

// The colour a sticky's tint is drawn in, over the surface colour.
export function stickyFill(color, tokens) {
  const tint = tokens.tints[color] || tokens.tints.yellow;
  return tokens.dark ? stronger(tint, STICKY_DARK_STRENGTH) : tint;
}

// ctx is already in board units (scaled by the camera).
export function drawSticky(ctx, el, zoom, tokens, layout, { hideText = false, authorLabel } = {}) {
  // In the dark theme the tint is drawn stronger (tokens.js, STICKY_DARK_STRENGTH).
  const fill = stickyFill(el.color, tokens);
  const ink = tokens.onTints[el.color] || tokens.text;
  if (zoom < FAR_ZOOM) {
    ctx.fillStyle = tokens.surface;
    ctx.fillRect(el.x, el.y, el.w, el.h);
    ctx.fillStyle = fill;
    ctx.fillRect(el.x, el.y, el.w, el.h);
    if (hideText) return;
    const { frame, laid } = laidOut(el, layout, tokens);
    paintFarLines(ctx, frame, laid, ink, el.y + el.h - STICKY_PAD);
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
    const { frame, laid } = laidOut(el, layout, tokens);
    ctx.save();
    ctx.beginPath();
    ctx.rect(el.x, el.y, el.w, el.h);
    ctx.clip();
    paintText(ctx, frame, laid, ink, el.y + el.h - STICKY_PAD - (el.show_author ? AUTHOR_H : 0));
    ctx.restore();
  }
  if (el.show_author && authorLabel) {
    const name = authorLabel(el);
    if (name) {
      ctx.font = `${AUTHOR_FONT}px ${tokens.font}`;
      ctx.fillStyle = ink;
      const base = ctx.globalAlpha;
      ctx.globalAlpha = base * 0.7;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(name, el.x + STICKY_PAD, el.y + el.h - STICKY_PAD, textWidth(el.w));
      ctx.globalAlpha = base;
    }
  }
}
