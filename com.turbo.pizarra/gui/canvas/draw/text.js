// Drawing text (whiteboard-frontend.md, sections 9 and 11): the painter that
// stickies, shapes and text boxes share (bold runs, underlined links, list
// markers), and the text box itself. ctx is already in board units.
import { FAR_ZOOM } from '../../limits.js';
import { textFrame, textTop, lineLeft, textBoxSize } from './frame.js';

// The laid-out text of an element in its frame.
export function laidOut(el, layout, tokens, h) {
  const frame = textFrame(el, tokens.font, h);
  return { frame, laid: layout.layout(el.id, el.text, frame.w, frame.fonts) };
}

export function paintText(ctx, frame, laid, ink, bottom = Infinity) {
  const { fonts, size, lineH } = frame;
  const top = textTop(frame, laid);
  ctx.fillStyle = ink;
  ctx.textBaseline = 'top';
  laid.lines.forEach((line, i) => {
    const y = top + i * lineH + (lineH - size) / 2;
    if (y > bottom) return;
    const left = lineLeft(frame, line);
    if (line.label) {
      ctx.font = fonts.regular;
      ctx.fillText(line.label, left + line.labelX, y);
    }
    for (const run of line.runs) {
      ctx.font = run.bold ? fonts.bold : fonts.regular;
      const x = left + line.x + run.x;
      ctx.fillText(run.text, x, y);
      if (run.href) ctx.fillRect(x, y + size * 1.08, run.w, Math.max(1, size / 14));
    }
  });
}

// Far zoom: one soft bar per line of text.
export function paintFarLines(ctx, frame, laid, ink, bottom = Infinity) {
  const top = textTop(frame, laid);
  ctx.fillStyle = ink;
  const base = ctx.globalAlpha;
  ctx.globalAlpha = base * 0.35;
  laid.lines.forEach((line, i) => {
    const w = line.w - line.x;
    if (w <= 0) return;
    const y = top + i * frame.lineH + frame.lineH * 0.3;
    if (y + frame.lineH * 0.4 > bottom) return;
    ctx.fillRect(lineLeft(frame, line) + line.x, y, w, frame.lineH * 0.4);
  });
  ctx.globalAlpha = base;
}

// The box a text box is drawn in: its measured size, not the stored one.
export function textBoxBox(el, layout, tokens) {
  const { laid } = laidOut(el, layout, tokens);
  const { w, h } = textBoxSize(el, laid);
  return { x: el.x, y: el.y, w, h };
}

export function drawTextBox(ctx, el, zoom, tokens, layout, { hideText = false } = {}) {
  if (hideText) return;
  const { frame, laid } = laidOut(el, layout, tokens);
  if (zoom < FAR_ZOOM) paintFarLines(ctx, frame, laid, tokens.textSecondary);
  else paintText(ctx, frame, laid, tokens.text);
}
