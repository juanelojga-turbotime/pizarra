// Drawing a table (whiteboard-frontend.md, section 9; product 6.5): a surface
// box with grid lines from the border token, column widths from `col_widths`,
// and each row as tall as its tallest cell. Its geometry (where each row,
// column and cell is) is shared by drawing, hit testing, the editor and the
// tools; no DOM, so `node --test` runs it.
import {
  TABLE_FONT, TABLE_PAD, TABLE_ROW_H, FAR_ZOOM, STICKY_LINE, STRIP_PX, STRIP_GAP_PX, TABLE_PLUS_R, TABLE_PLUS_HIT_PX, COL_EDGE_PX,
} from '../../limits.js';
import { toScreen } from '../camera.js';
import { fontsFor } from '../../text/layout.js';
import { cellKey, splitKey, colWidth, cellStyle } from '../../tools/table.js';
import { stronger } from '../tokens.js';
import { paintText, paintFarLines } from './text.js';

const EMPTY = { s: '', marks: [] };
export const TABLE_LINE_H = TABLE_FONT * STICKY_LINE;

// The text size of cell `key`: its own, else the table's `font_size`, else
// TABLE_FONT (Juan's FigJam review, 10 Dec 2026).
export function cellSize(el, key) {
  return cellStyle(el, key)?.size || el.font_size || TABLE_FONT;
}

// The colour a cell is filled with, or null for none: ink is the text colour
// (dark in the light theme), muted the secondary background, a tint as a sticky's.
export function cellFill(style, tokens) {
  const f = style?.fill;
  if (!f) return null;
  if (f === 'ink') return tokens.text;
  if (f === 'muted') return tokens.secondary || tokens.border;
  const tint = tokens.tints?.[f];
  return tint ? (tokens.dark ? stronger(tint, 1.5) : tint) : null;
}

// Whether a colour has no transparency: anything but an rgba() (or rgb() with
// an alpha) below 1.
function opaque(color) {
  const m = /^rgba?\(([^)]*)\)$/.exec(String(color).trim());
  if (!m) return true;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean);
  return parts.length < 4 || Number(parts[3]) >= 1;
}

// The colour of a cell's text: its own choice, else what reads on its fill.
export function cellInk(style, tokens) {
  const c = style?.color;
  if (c === 'ink') return tokens.text;
  if (c === 'paper') return tokens.surface;
  if (c && tokens.tints?.[c]) {
    // A translucent tint made 8x strong is a saturated ink; an opaque tint
    // (blue is a pale #E2EAF1) cannot strengthen, so use its on-tint ink.
    const tint = tokens.tints[c];
    return opaque(tint) && tokens.onTints?.[c] ? tokens.onTints[c] : stronger(tint, 8);
  }
  const f = style?.fill;
  if (f === 'ink') return tokens.surface;
  if (f && tokens.onTints?.[f]) return tokens.onTints[f];
  return tokens.text;
}

// The text frame of one cell whose column starts at x (width w) and whose row
// starts at y (height h), for text of `size` (TABLE_FONT by default).
export function cellFrame(x, y, w, h, family, size = TABLE_FONT) {
  return {
    x: x + TABLE_PAD, y: y + TABLE_PAD, w: Math.max(1, w - 2 * TABLE_PAD), h: Math.max(1, h - 2 * TABLE_PAD),
    size, lineH: size * STICKY_LINE, fonts: fontsFor(size, family), align: 'left', valign: 'top',
  };
}

// The height a row needs for `lines` lines of `size` in its tallest cell.
export const rowNeed = (lines, size = TABLE_FONT) => Math.max(TABLE_ROW_H, Math.ceil(lines * size * STICKY_LINE + 2 * TABLE_PAD));

const cache = new WeakMap();

// Where everything in a table is, in board units: {x, y, w, h, cols: [{id, x,
// w}], rows: [{id, y, h}], cell(key) -> {frame, laid}}. The layout cache keeps
// each cell under "<table id>|<row id>:<col id>".
export function tableGeometry(el, layout, tokens) {
  const hit = cache.get(el);
  if (hit && hit.font === tokens.font && hit.layout === layout) return hit.geo;
  const cols = [];
  let x = el.x;
  for (const id of el.col_ids) {
    const w = colWidth(el, id);
    cols.push({ id, x, w });
    x += w;
  }
  const laid = new Map();
  const rows = [];
  let y = el.y;
  for (const rid of el.row_ids) {
    let h = 0;
    for (const col of cols) {
      const key = cellKey(rid, col.id);
      const size = cellSize(el, key);
      const text = el.cells?.[key];
      if (!text) { h = Math.max(h, rowNeed(1, size)); continue; }
      const l = layout.layout(`${el.id}|${key}`, text, Math.max(1, col.w - 2 * TABLE_PAD), fontsFor(size, tokens.font));
      laid.set(key, l);
      h = Math.max(h, rowNeed(l.lines.length, size));
    }
    rows.push({ id: rid, y, h });
    y += h;
  }
  const geo = {
    x: el.x, y: el.y, w: x - el.x, h: y - el.y, cols, rows,
    cell(key) {
      const [rid, cid] = splitKey(key);
      const r = rows.find((row) => row.id === rid);
      const col = cols.find((cc) => cc.id === cid);
      if (!r || !col) return null;
      const frame = cellFrame(col.x, r.y, col.w, r.h, tokens.font, cellSize(el, key));
      return { frame, laid: laid.get(key) || layout.layout(`${el.id}|${key}`, EMPTY, frame.w, frame.fonts), row: r, col };
    },
  };
  cache.set(el, { font: tokens.font, layout, geo });
  return geo;
}

// The box a table is drawn in: as wide as its columns, as tall as its rows.
export function tableBox(el, layout, tokens) {
  const g = tableGeometry(el, layout, tokens);
  return { x: g.x, y: g.y, w: g.w, h: g.h };
}

// The size fields a table sends after its text, rows or columns change.
export function tableSize(el, layout, tokens) {
  const g = tableGeometry(el, layout, tokens);
  return { w: Math.max(1, Math.round(g.w)), h: Math.max(1, Math.ceil(g.h)) };
}

// The cell under board point (bx, by): {row, col, key}, or null.
export function cellAt(geo, bx, by) {
  const col = geo.cols.find((c) => bx >= c.x && bx < c.x + c.w);
  const row = geo.rows.find((r) => by >= r.y && by < r.y + r.h);
  return col && row ? { row: row.id, col: col.id, key: cellKey(row.id, col.id) } : null;
}

// ctx is already in board units. `hideCell` is the key of the cell whose text
// the editor shows.
// The header: the first row's box, drawn on the secondary background with a
// strong line under it (issue #45). Drawing only: nothing is stored for it.
export function headerBand(g) {
  const r = g.rows[0];
  return r ? { x: g.x, y: r.y, w: g.w, h: r.h } : null;
}

export function drawTable(ctx, el, zoom, tokens, layout, { hideCell = null, hideText = false } = {}) {
  const g = tableGeometry(el, layout, tokens);
  ctx.fillStyle = tokens.surface;
  ctx.fillRect(g.x, g.y, g.w, g.h);
  const head = headerBand(g);
  if (head && tokens.secondary) {
    ctx.fillStyle = tokens.secondary;
    ctx.fillRect(head.x, head.y, head.w, head.h);
  }
  // Each styled cell's fill, over the surface and the header band.
  if (el.cell_styles) {
    for (const r of g.rows) {
      for (const c of g.cols) {
        const fill = cellFill(el.cell_styles[cellKey(r.id, c.id)], tokens);
        if (!fill) continue;
        ctx.fillStyle = fill;
        ctx.fillRect(c.x, r.y, c.w, r.h);
      }
    }
  }
  const line = Math.max(1, 1 / Math.max(zoom, 0.5));
  ctx.fillStyle = tokens.border;
  for (const c of g.cols.slice(1)) ctx.fillRect(c.x - line / 2, g.y, line, g.h);
  g.rows.slice(1).forEach((r, i) => {
    ctx.fillStyle = i === 0 ? tokens.borderStrong : tokens.border;
    ctx.fillRect(g.x, r.y - line / 2, g.w, line);
  });
  ctx.strokeStyle = tokens.borderStrong;
  ctx.lineWidth = line;
  ctx.strokeRect(g.x, g.y, g.w, g.h);
  if (hideText) return;
  for (const r of g.rows) {
    for (const c of g.cols) {
      const key = cellKey(r.id, c.id);
      if (key === hideCell || !el.cells?.[key]) continue;
      const cell = g.cell(key);
      const style = el.cell_styles?.[key];
      if (zoom < FAR_ZOOM) paintFarLines(ctx, cell.frame, cell.laid, style ? cellInk(style, tokens) : tokens.textSecondary);
      else paintText(ctx, cell.frame, cell.laid, cellInk(style, tokens));
    }
  }
}

// ---- the handles beside a selected table (screen pixels) ----

// Where the row and column handles, the edges between them and the pluses
// sit for a table of geometry `geo` under camera `cam`.
export function tableChrome(geo, cam) {
  const z = cam.zoom;
  const [x0, y0] = toScreen(cam, geo.x, geo.y);
  const top = y0 - STRIP_GAP_PX - STRIP_PX;
  const left = x0 - STRIP_GAP_PX - STRIP_PX;
  const cols = geo.cols.map((c) => ({ id: c.id, x: x0 + (c.x - geo.x) * z, w: c.w * z }));
  const rows = geo.rows.map((r) => ({ id: r.id, y: y0 + (r.y - geo.y) * z, h: r.h * z }));
  return {
    x0, y0, w: geo.w * z, h: geo.h * z, top, left, cols, rows,
    colEdges: [{ after: null, x: x0 }, ...cols.map((c) => ({ after: c.id, x: c.x + c.w }))],
    rowEdges: [{ after: null, y: y0 }, ...rows.map((r) => ({ after: r.id, y: r.y + r.h }))],
    colPlusY: top - TABLE_PLUS_R - 2,
    rowPlusX: left - TABLE_PLUS_R - 2,
  };
}

const nearest = (edges, key, v) => edges.reduce((best, e) => (Math.abs(e[key] - v) < Math.abs(best[key] - v) ? e : best));

// The edge whose plus shows while the pointer is near the handles: {kind,
// after}, or null. The plus of a row or column edge appears only there, so an
// unseen plus can never be clicked. The band runs from beyond the pluses down
// to the table's edge, the gap under the handles included (issue #43).
export function plusHover(ch, sx, sy) {
  const r = TABLE_PLUS_R + TABLE_PLUS_HIT_PX;
  if (sy >= ch.colPlusY - r && sy < ch.y0 && sx >= ch.x0 - r && sx <= ch.x0 + ch.w + r) {
    return { kind: 'col', after: nearest(ch.colEdges, 'x', sx).after };
  }
  if (sx >= ch.rowPlusX - r && sx < ch.x0 && sy >= ch.y0 - r && sy <= ch.y0 + ch.h + r) {
    return { kind: 'row', after: nearest(ch.rowEdges, 'y', sy).after };
  }
  return null;
}

// Where the plus of edge `hover` is drawn.
export function plusPoint(ch, hover) {
  if (hover.kind === 'col') return [ch.colEdges.find((e) => e.after === hover.after)?.x ?? ch.x0, ch.colPlusY];
  return [ch.rowPlusX, ch.rowEdges.find((e) => e.after === hover.after)?.y ?? ch.y0];
}

// What is under screen point (sx, sy): the shown plus {type: 'plus', kind,
// after}, a column line {type: 'edge', col} (in the handles or the table), a
// row or column handle {type: 'bar', kind, id}, or null.
export function chromeAt(ch, sx, sy, hover = plusHover(ch, sx, sy)) {
  if (hover) {
    const [px, py] = plusPoint(ch, hover);
    if (Math.hypot(sx - px, sy - py) <= TABLE_PLUS_R + TABLE_PLUS_HIT_PX) return { type: 'plus', ...hover };
  }
  if (sy >= ch.top && sy <= ch.y0 + ch.h) {
    for (const e of ch.colEdges.slice(1)) if (Math.abs(sx - e.x) <= COL_EDGE_PX) return { type: 'edge', col: e.after };
  }
  if (sy >= ch.top && sy < ch.y0) {
    const c = ch.cols.find((col) => sx >= col.x && sx < col.x + col.w);
    if (c) return { type: 'bar', kind: 'col', id: c.id };
  }
  if (sx >= ch.left && sx < ch.x0) {
    const r = ch.rows.find((row) => sy >= row.y && sy < row.y + row.h);
    if (r) return { type: 'bar', kind: 'row', id: r.id };
  }
  return null;
}

// ui: {geo, part: {kind, id} | null, hover: {kind, after} | null, editCell: key | null,
//      range: {r0, c0, r1, c1} | null (the selected cells),
//      handles: bool (the row and column handles; not while someone else holds it)}
export function drawTableChrome(ctx, cam, tokens, ui) {
  const ch = tableChrome(ui.geo, cam);
  ctx.save();
  if (ui.handles) {
    for (const c of ch.cols) {
      const on = ui.part && ui.part.kind === 'col' && ui.part.id === c.id;
      ctx.fillStyle = on ? tokens.accent : tokens.border;
      bar(ctx, c.x + 1, ch.top, Math.max(1, c.w - 2), STRIP_PX);
    }
    for (const r of ch.rows) {
      const on = ui.part && ui.part.kind === 'row' && ui.part.id === r.id;
      ctx.fillStyle = on ? tokens.accent : tokens.border;
      bar(ctx, ch.left, r.y + 1, STRIP_PX, Math.max(1, r.h - 2));
    }
  }
  ctx.strokeStyle = tokens.accent;
  ctx.lineWidth = 2;
  if (ui.part) {
    const c = ui.part.kind === 'col' ? ch.cols.find((x) => x.id === ui.part.id) : null;
    const r = ui.part.kind === 'row' ? ch.rows.find((x) => x.id === ui.part.id) : null;
    const box = c ? [c.x, ch.y0, c.w, ch.h] : r ? [ch.x0, r.y, ch.w, r.h] : null;
    if (box) {
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = tokens.accent;
      ctx.fillRect(...box);
      ctx.globalAlpha = 1;
      ctx.strokeRect(...box);
    }
  }
  if (ui.range && !ui.editCell) {
    const r0 = ui.geo.rows[ui.range.r0]; const r1 = ui.geo.rows[ui.range.r1];
    const c0 = ui.geo.cols[ui.range.c0]; const c1 = ui.geo.cols[ui.range.c1];
    if (r0 && r1 && c0 && c1) {
      const [x, y] = toScreen(cam, c0.x, r0.y);
      const box = [x, y, (c1.x + c1.w - c0.x) * cam.zoom, (r1.y + r1.h - r0.y) * cam.zoom];
      ctx.strokeRect(...box); // border only, no fill tint
    }
  }
  if (ui.editCell) {
    const cell = ui.geo.cell(ui.editCell);
    if (cell) {
      const [x, y] = toScreen(cam, cell.col.x, cell.row.y);
      ctx.strokeRect(x, y, cell.col.w * cam.zoom, cell.row.h * cam.zoom);
    }
  }
  if (ui.handles && ui.hover) {
    const [px, py] = plusPoint(ch, ui.hover);
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ui.hover.kind === 'col') { ctx.moveTo(px, ch.top); ctx.lineTo(px, ch.y0 + ch.h); }
    else { ctx.moveTo(ch.left, py); ctx.lineTo(ch.x0 + ch.w, py); }
    ctx.stroke();
    ctx.fillStyle = tokens.surface;
    ctx.strokeStyle = tokens.borderStrong;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(px, py, TABLE_PLUS_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = tokens.text;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    const arm = Math.round(TABLE_PLUS_R / 2);
    ctx.beginPath();
    ctx.moveTo(px - arm, py); ctx.lineTo(px + arm, py);
    ctx.moveTo(px, py - arm); ctx.lineTo(px, py + arm);
    ctx.stroke();
  }
  ctx.restore();
}

function bar(ctx, x, y, w, h) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, 3); else ctx.rect(x, y, w, h);
  ctx.fill();
}
