// Drawing an arrow (whiteboard-frontend.md, section 9): a line in the secondary
// text colour (the strong border colour was too faint in the dark theme) along its route (canvas/route.js), an open arrowhead at the `to`
// end (two lines of the arrow's stroke width, spec #178 part C), and its label in the middle on a small surface-coloured box. Below
// FAR_ZOOM the line stays and the label is left out.
import { ARROW_WIDTH, ARROW_HEAD, LABEL_FONT, LABEL_PAD, FAR_ZOOM } from '../../limits.js';
import { fontsFor } from '../../text/layout.js';
import { textOf } from '../../text/model.js';
import { routeOf, midPoint, routeBox } from '../route.js';
import { lineHeight } from './frame.js';
import { paintText } from './text.js';

// The label's frame and lines, centred on board point `mid`. The text is laid
// out on one unbroken width (lines break only at new lines), and each line is
// centred in the frame.
export function labelLayout(el, mid, layout, tokens, text = el.label) {
  const fonts = fontsFor(LABEL_FONT, tokens.font);
  const laid = layout.layout(el.id, text, Infinity, fonts);
  const lineH = lineHeight(LABEL_FONT);
  const w = Math.max(Math.ceil(laid.width), LABEL_FONT / 2);
  const h = laid.lines.length * lineH;
  const frame = { x: mid[0] - w / 2, y: mid[1] - h / 2, w, h, size: LABEL_FONT, lineH, fonts, align: 'center', valign: 'top' };
  const box = { x: frame.x - LABEL_PAD, y: frame.y - LABEL_PAD, w: w + 2 * LABEL_PAD, h: h + 2 * LABEL_PAD };
  return { frame, laid, box };
}

const union = (a, b) => {
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

// Everything drawing and hit testing need about an arrow: {points, label,
// box}, or null while an end's element is missing. boxOf(id) answers an
// element's drawn box. With `editing`, an empty label still gets its box.
export function arrowGeometry(el, boxOf, layout, tokens, { editing = false } = {}) {
  const points = routeOf(el, boxOf);
  if (!points) return null;
  const show = editing || textOf(el.label || { s: '', marks: [] }).length > 0;
  const label = show ? labelLayout(el, midPoint(points), layout, tokens) : null;
  return { points, label, box: union(routeBox(points), label && label.box) };
}

// The arrowhead at the end of the route: [tip, left, right], or null for a
// route of no length. The head is open: two lines, left to tip and tip to
// right (spec #178, part C).
export function headOf(points, size = ARROW_HEAD) {
  const tip = points[points.length - 1];
  for (let i = points.length - 2; i >= 0; i--) {
    const p = points[i];
    const d = Math.hypot(tip[0] - p[0], tip[1] - p[1]);
    if (d < 1e-6) continue;
    const ux = (tip[0] - p[0]) / d;
    const uy = (tip[1] - p[1]) / d;
    const len = Math.min(size, d);
    const bx = tip[0] - ux * len;
    const by = tip[1] - uy * len;
    const half = len / 2;
    return [tip, [bx - uy * half, by + ux * half], [bx + uy * half, by - ux * half]];
  }
  return null;
}

// The open head's two lines, [[left, tip], [tip, right]], or [] without a head.
// The canvas, the Quick-add preview and PNG export all draw these, through
// drawArrow.
export function headSegments(head) {
  return head ? [[head[1], head[0]], [head[0], head[2]]] : [];
}

// The route as a path, all the way to the tip: the open head's lines meet there.
export function tracePath(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
}

// ctx is in board units. geo comes from arrowGeometry.
export function drawArrow(ctx, el, zoom, tokens, geo, { hideText = false } = {}) {
  if (!geo) return;
  const ink = tokens.textSecondary;
  const head = headOf(geo.points);
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(ARROW_WIDTH, 1 / zoom);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  tracePath(ctx, geo.points);
  ctx.stroke();
  // The open head: its two lines in one stroke, same ink and width as the line.
  const [a, b] = headSegments(head);
  if (a) {
    ctx.beginPath();
    ctx.moveTo(...a[0]);
    ctx.lineTo(...a[1]);
    ctx.lineTo(...b[1]);
    ctx.stroke();
  }
  if (!geo.label || zoom < FAR_ZOOM) return;
  const { frame, laid, box } = geo.label;
  ctx.fillStyle = tokens.surface;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(box.x, box.y, box.w, box.h, 4) : ctx.rect(box.x, box.y, box.w, box.h);
  ctx.fill();
  if (!hideText) paintText(ctx, frame, laid, tokens.text);
}
