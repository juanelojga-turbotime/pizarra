// Draws the scene layer (whiteboard-frontend.md, section 9): the board background,
// the dot grid, then the elements in view: sections first, by z, then the rest,
// by z, so sections always sit behind (whiteboard-product.md, section 6.1).
import { DOT_SPACING, DOT_MIN_PX } from '../limits.js';
import { viewRect } from './camera.js';
import { drawSticky } from './draw/sticky.js';
import { drawShape, shapeHeight } from './draw/shape.js';
import { drawTextBox, textBoxBox } from './draw/text.js';
import { drawArrow } from './draw/arrow.js';
import { drawSection } from './draw/section.js';
import { drawTable, tableBox } from './draw/table.js';
import { isShape } from './draw/frame.js';

// Draws one element of any type. ctx is in board units. An arrow needs its
// geometry in opts.geo (draw/arrow.js, arrowGeometry).
export function drawElement(ctx, el, zoom, tokens, layout, opts = {}) {
  if (el.type === 'arrow') drawArrow(ctx, el, zoom, tokens, opts.geo, opts);
  else if (el.type === 'section') drawSection(ctx, el, zoom, tokens, opts);
  else if (el.type === 'sticky') drawSticky(ctx, el, zoom, tokens, layout, opts);
  else if (isShape(el)) drawShape(ctx, el, zoom, tokens, layout, opts);
  else if (el.type === 'text') drawTextBox(ctx, el, zoom, tokens, layout, opts);
  else if (el.type === 'table') drawTable(ctx, el, zoom, tokens, layout, opts);
}

// The box an element is drawn in: a shape is never shorter than its text needs,
// and a text box is as big as its text.
export function drawnBox(el, layout, tokens) {
  if (isShape(el)) return { x: el.x, y: el.y, w: el.w, h: shapeHeight(el, layout, tokens) };
  if (el.type === 'text') return textBoxBox(el, layout, tokens);
  if (el.type === 'table') return tableBox(el, layout, tokens);
  return { x: el.x, y: el.y, w: el.w, h: el.h };
}

// The spacing of dots in board units at this zoom: every other dot is skipped
// while dots would be closer than DOT_MIN_PX on screen.
export function dotSpacing(zoom) {
  let s = DOT_SPACING;
  while (s * zoom < DOT_MIN_PX) s *= 2;
  return s;
}

export const byZ = (a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// The drawing order: sections first, by z; then everything else, by z.
export const drawOrder = (a, b) => ((a.type === 'section') === (b.type === 'section') ? byZ(a, b)
  : a.type === 'section' ? -1 : 1);

// world: { visible(rect) -> elements, skip: Set of ids drawn on the overlay,
//          editing: id whose text the editor shows, editCell: the key of the
//          table cell the editor shows, layout, authorLabel(el),
//          arrowGeo(el) -> an arrow's geometry, renaming: id of the section
//          whose name field is open, sectionPlaceholder: the name of an unnamed section }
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
  const els = world.visible(viewRect(cam, width, height)).sort(drawOrder);
  ctx.save();
  ctx.setTransform(ctx.getTransform().scale(cam.zoom, cam.zoom).translate(-cam.x, -cam.y));
  for (const el of els) {
    if (world.skip.has(el.id)) continue;
    drawElement(ctx, el, cam.zoom, tokens, world.layout,
      { hideText: el.id === world.editing && el.type !== 'table',
        hideCell: el.id === world.editing ? world.editCell : null, authorLabel: world.authorLabel,
        geo: el.type === 'arrow' ? world.arrowGeo(el) : null,
        hideName: el.id === world.renaming, placeholder: world.sectionPlaceholder });
  }
  ctx.restore();
}
