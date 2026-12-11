// The table tool and the table's own rules (whiteboard-frontend.md, sections 6, 10
// and 11; product 6.5). The first half is pure and has no DOM: a new table, the
// `table` change applied here exactly as the server applies it, cells merged per
// cell, and the order Tab walks the cells in. The store uses it, so a change is
// drawn at once. The second half is the table tool's Popover (rows and columns,
// then a click places the table).
import {
  TABLE_ROWS, TABLE_COLS, TABLE_COL_W, TABLE_COL_MIN, TABLE_ROW_H, MAX_TABLE_ROWS, MAX_TABLE_COLS,
} from '../limits.js';
import { newId, zAbove } from '../ids.js';
import { h, newId as domId } from '../ui/dom.js';

export const cellKey = (row, col) => `${row}:${col}`;
export const splitKey = (key) => { const i = key.indexOf(':'); return [key.slice(0, i), key.slice(i + 1)]; };
export const colWidth = (el, col) => el.col_widths?.[col] ?? TABLE_COL_W;

const clampInt = (v, lo, hi, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
};

// A new table of `rows` by `cols` empty cells, centred on board point (x, y).
export function newTable(store, x, y, rows = TABLE_ROWS, cols = TABLE_COLS) {
  rows = clampInt(rows, 1, MAX_TABLE_ROWS, TABLE_ROWS);
  cols = clampInt(cols, 1, MAX_TABLE_COLS, TABLE_COLS);
  const w = cols * TABLE_COL_W;
  const hh = rows * TABLE_ROW_H;
  return {
    id: newId(), type: 'table', x: Math.round(x - w / 2), y: Math.round(y - hh / 2), w, h: hh,
    z: zAbove(store.zRange().top), locked: false,
    row_ids: Array.from({ length: rows }, () => newId()),
    col_ids: Array.from({ length: cols }, () => newId()),
    col_widths: {}, cells: {},
  };
}

const isEmpty = (text) => !text || (text.s === '' && !(text.marks && text.marks.length));

// `cells` of a set, merged per cell into the table's cells: a cell set to null
// or to empty text is cleared, and a cell of a row or column that is gone is
// dropped (the delete wins), as on the server.
export function mergeCells(el, given) {
  const rows = new Set(el.row_ids || []);
  const cols = new Set(el.col_ids || []);
  const out = { ...(el.cells || {}) };
  for (const [key, text] of Object.entries(given || {})) {
    const [row, col] = splitKey(key);
    if (!rows.has(row) || !cols.has(col)) continue;
    if (isEmpty(text)) delete out[key];
    else out[key] = text;
  }
  return out;
}

// The style choices of a table, as on the server (model.py): the text sizes,
// a cell's fill (none, ink = the text colour, muted, the tints) and its text
// colour (ink, paper = the surface colour, the tints).
export const TABLE_FONT_SIZES = [12, 14, 18, 24, 32];
export const CELL_FILLS = ['ink', 'muted', 'yellow', 'orange', 'pink', 'red', 'purple', 'blue', 'cyan', 'teal', 'green'];
export const CELL_INKS = ['ink', 'paper', 'yellow', 'orange', 'pink', 'red', 'purple', 'blue', 'cyan', 'teal', 'green'];

// `cell_styles` of a set, merged per cell and per key inside a cell, as on the
// server: null (or fill "none") clears a key, a cell set to null is cleared.
export function mergeCellStyles(el, given) {
  const rows = new Set(el.row_ids || []);
  const cols = new Set(el.col_ids || []);
  const out = {};
  for (const [k, v] of Object.entries(el.cell_styles || {})) out[k] = { ...v };
  for (const [key, st] of Object.entries(given || {})) {
    const [row, col] = splitKey(key);
    if (!rows.has(row) || !cols.has(col)) continue;
    if (!st) { delete out[key]; continue; }
    const cur = out[key] || {};
    for (const [k, v] of Object.entries(st)) {
      if (v === null || v === undefined || (k === 'fill' && v === 'none')) delete cur[k];
      else cur[k] = v;
    }
    if (Object.keys(cur).length) out[key] = cur; else delete out[key];
  }
  return out;
}

// The style of one cell: its own keys over nothing. The size falls back to the
// table's `font_size`, then to TABLE_FONT.
export const cellStyle = (el, key) => (el.cell_styles && el.cell_styles[key]) || null;

// The cells a style choice goes to: a selected row or column (`part`), or
// every cell of the table.
export function styleTargets(el, part = null) {
  const rows = part && part.kind === 'row' ? [part.id] : el.row_ids;
  const cols = part && part.kind === 'col' ? [part.id] : el.col_ids;
  const keys = [];
  for (const r of rows) for (const c of cols) if (el.row_ids.includes(r) && el.col_ids.includes(c)) keys.push(cellKey(r, c));
  return keys;
}

// The value of style key `k` shared by every cell in `keys`, or null.
export function sharedStyle(el, keys, k, dflt = null) {
  const vals = new Set(keys.map((key) => cellStyle(el, key)?.[k] ?? dflt));
  return vals.size === 1 ? [...vals][0] : null;
}

const ACTIONS = {
  insert_row: ['row_ids', 'insert'], insert_col: ['col_ids', 'insert'],
  delete_row: ['row_ids', 'delete'], delete_col: ['col_ids', 'delete'],
  move_row: ['row_ids', 'move'], move_col: ['col_ids', 'move'],
};

function put(ids, target, after) {
  const i = after === null || after === undefined ? 0 : ids.includes(after) ? ids.indexOf(after) + 1 : ids.length;
  ids.splice(i, 0, target);
}

// A `table` change applied to a table, as the server does (backend section 7):
// every action is safe to repeat, and an `after` that is gone puts the row or
// column at the end. The last row or column is never deleted.
export function tableAction(el, change) {
  const spec = ACTIONS[change.action];
  if (!el || el.type !== 'table' || !spec) return el;
  const [key, kind] = spec;
  const { target, after } = change;
  const ids = [...el[key]];
  const out = { ...el };
  if (kind === 'insert') {
    if (el.row_ids.includes(target) || el.col_ids.includes(target)) return el;
    put(ids, target, after);
  } else if (kind === 'delete') {
    if (!ids.includes(target) || ids.length === 1) return el;
    ids.splice(ids.indexOf(target), 1);
    const side = key === 'row_ids' ? 0 : 1;
    out.cells = Object.fromEntries(Object.entries(el.cells || {}).filter(([k]) => splitKey(k)[side] !== target));
    if (el.cell_styles) {
      out.cell_styles = Object.fromEntries(Object.entries(el.cell_styles).filter(([k]) => splitKey(k)[side] !== target));
      if (!Object.keys(out.cell_styles).length) delete out.cell_styles;
    }
    if (key === 'col_ids') out.col_widths = Object.fromEntries(Object.entries(el.col_widths || {}).filter(([k]) => k !== target));
  } else {
    if (!ids.includes(target) || target === after) return el;
    ids.splice(ids.indexOf(target), 1);
    put(ids, target, after);
  }
  out[key] = ids;
  return out;
}

// The change that adds a row or column (kind 'row' or 'col') after `after`
// (null for the start), with a new id.
export function insertChange(el, kind, after) {
  return { op: 'table', id: el.id, action: `insert_${kind}`, target: newId(), after: after ?? null };
}

export function deleteChange(el, kind, target) {
  return { op: 'table', id: el.id, action: `delete_${kind}`, target };
}

// Whether a row or column can be added or deleted without passing the limits.
export const canInsert = (el, kind) => (kind === 'row' ? el.row_ids.length < MAX_TABLE_ROWS : el.col_ids.length < MAX_TABLE_COLS);
export const canDelete = (el, kind) => (kind === 'row' ? el.row_ids : el.col_ids).length > 1;

// The cell Tab (or Shift plus Tab) goes to from `key`: along the row, then to
// the next row. Null past the last (or before the first) cell.
export function nextCell(el, key, back = false) {
  const [row, col] = splitKey(key);
  let r = el.row_ids.indexOf(row);
  let c = el.col_ids.indexOf(col);
  if (r < 0 || c < 0) return null;
  c += back ? -1 : 1;
  if (c >= el.col_ids.length) { c = 0; r += 1; }
  if (c < 0) { c = el.col_ids.length - 1; r -= 1; }
  if (r < 0 || r >= el.row_ids.length) return null;
  return cellKey(el.row_ids[r], el.col_ids[c]);
}

export const firstCell = (el) => cellKey(el.row_ids[0], el.col_ids[0]);

// ---- the table tool's Popover ----

// The Popover the table tool opens from its toolbar button: two NumberInputs,
// rows and columns. Answers {rows(), cols(), open(), close()}.
export function attachTablePicker(button, t) {
  const pid = domId('table-picker');
  const field = (label, value, max) => {
    const id = domId('n');
    const input = h('input', {
      className: 'pana-text-input__input pana-number-input__input', id, type: 'text', inputmode: 'numeric',
      role: 'spinbutton', 'aria-valuemin': '1', 'aria-valuemax': String(max), 'aria-valuenow': String(value), value: String(value),
    });
    const row = h('div', { className: 'pana-field' },
      h('div', { className: 'pana-field__labels' }, h('label', { className: 'pana-field__label', for: id }, label)),
      h('div', { className: 'pana-field__control' }, h('div', { className: 'pana-text-input pana-text-input--sm pana-number-input' }, input)));
    return { row, input };
  };
  const rows = field(t('table.rows'), TABLE_ROWS, MAX_TABLE_ROWS);
  const cols = field(t('table.cols'), TABLE_COLS, MAX_TABLE_COLS);
  const pop = h('div', {
    className: 'pana-popover board-table-picker', id: pid, popover: 'auto', role: 'dialog',
    'aria-label': t('table.picker'), 'data-placement': 'above', 'data-alignment': 'center',
    'data-close-label': t('common.close'),
  }, h('div', { className: 'board-table-picker__fields' }, rows.row, cols.row),
  h('p', { className: 'board-table-picker__hint' }, t('table.hint')));
  // The Popover lives in <body>, outside the board area, so typing a number
  // never reaches the tool keys; the NumberInputs' arrow keys work on document.
  pop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); api?.close(); }
  });
  document.body.append(pop);
  button.setAttribute('aria-controls', pid);
  button.setAttribute('aria-haspopup', 'dialog');
  const api = window.PanaPopover?.attach(button);
  const read = (f, max, dflt) => clampInt(f.input.value, 1, max, dflt);
  return {
    rows: () => read(rows, MAX_TABLE_ROWS, TABLE_ROWS),
    cols: () => read(cols, MAX_TABLE_COLS, TABLE_COLS),
    close: () => api?.close(),
    remove: () => pop.remove(),
  };
}

// ---- clicks and drags on a selected table ----

// The table's own pointer work, on the overlay, ahead of the select tool
// (tools/select.js): with one table selected, a handle beside it selects a row
// or column, a plus adds one, a column line drags its width, and a click on a
// cell opens the editor there. A double-click on any table opens the cell
// under it. b: {view, area, store, state, canEdit, tool, isSpace, selection(),
// held: {has}, geo(el), chrome(el), editCell(id, key), apply(changes),
// sized(el) -> {w, h}, resizing(el | null), markOverlay, toast(key)}.
export function attachTable(b) {
  const over = b.view.overlay;
  let press = null;   // {id, sx, sy, kind: 'edge' | 'cell', ...}

  function point(e) {
    const r = over.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  // The one selected table that can be changed now, or null.
  function selected() {
    if (b.tool() !== 'select' || !b.canEdit() || b.selection().size !== 1) return null;
    const el = b.store.get([...b.selection()][0]);
    return el && el.type === 'table' && !el.locked && !b.held.has(el.id) ? el : null;
  }

  function setPart(part) {
    b.state.table.part = part;
    b.markOverlay();
    b.partChanged?.();
  }

  function insert(el, kind, after) {
    if (!canInsert(el, kind)) { b.toast(kind === 'row' ? 'table.maxRows' : 'table.maxCols'); return; }
    const change = insertChange(el, kind, after);
    b.apply([change, { op: 'set', id: el.id, fields: b.sized(tableAction(el, change)) }]);
  }

  // The cell a plain press last landed on, so a later Shift+click has an anchor.
  let lastPress = null;
  function remember(e) {
    if (e.shiftKey || e.button !== 0) return;
    const [bx, by] = toBoardPoint(...point(e));
    for (const x of b.store.all()) {
      if (x.type !== 'table') continue;
      const cell = cellAtGeo(b.geo(x), bx, by);
      if (cell) { lastPress = { id: x.id, key: cell.key }; return; }
    }
    lastPress = null;
  }

  function down(e) {
    press = null;
    if (e.button !== 0 || b.isSpace()) return;
    const el = selected();
    if (!el) { remember(e); return; }
    const [sx, sy] = point(e);
    const hit = chromeAtFor(el, sx, sy);
    if (hit) {
      e.stopImmediatePropagation();
      e.preventDefault();
      b.area.focus({ preventScroll: true });
      try { over.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
      if (hit.type === 'plus') { setPart(null); insert(el, hit.kind, hit.after); return; }
      if (hit.type === 'bar') { setPart({ kind: hit.kind, id: hit.id }); return; }
      press = { id: e.pointerId, sx, sy, kind: 'edge', el, col: hit.col, w0: colWidth(el, hit.col) };
      return;
    }
    const geo = b.geo(el);
    const [bx, by] = toBoardPoint(sx, sy);
    const cell = cellAtGeo(geo, bx, by);
    if (cell) {
      if (b.state.table.part) setPart(null);
      const range = b.cellRange?.();
      const mine = range && range.el.id === el.id;
      if ((mine || e.shiftKey) && !b.editorOpen?.()) {
        // Cells already selected: a press selects (Shift grows the range) and a
        // drag sweeps a range, instead of moving the table.
        e.stopImmediatePropagation();
        e.preventDefault();
        b.area.focus({ preventScroll: true });
        try { over.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
        // Spreadsheet rule: Shift selects the whole rectangle from the fixed
        // anchor (never toggles); with no range yet, the anchor is the cell
        // the click that selected the table landed on.
        const known = lastPress && lastPress.id === el.id && cellIndex(el, lastPress.key) ? lastPress.key : cell.key;
        const anchor = e.shiftKey ? (mine ? range.anchor : known) : cell.key;
        b.selectCells(anchor, cell.key);
        press = { id: e.pointerId, sx, sy, kind: 'range', el, anchor };
        return;
      }
      lastPress = { id: el.id, key: cell.key };
      press = { id: e.pointerId, sx, sy, kind: 'cell', el, key: cell.key, shift: e.shiftKey };
    }
  }

  function move(e) {
    const [sx, sy] = point(e);
    if (press && e.pointerId === press.id && press.kind === 'edge') {
      e.stopImmediatePropagation();
      const w = Math.max(TABLE_COL_MIN, Math.round(press.w0 + (sx - press.sx) / b.view.camera.zoom));
      const next = { ...press.el, col_widths: { ...press.el.col_widths, [press.col]: w } };
      b.resizing({ ...next, ...b.sized(next) });
      return;
    }
    if (press && e.pointerId === press.id && press.kind === 'range') {
      e.stopImmediatePropagation();
      const [bx, by] = toBoardPoint(sx, sy);
      const g = b.geo(press.el);
      // Past the table's edge, the nearest row and column.
      const cx = Math.max(g.x, Math.min(g.x + g.w - 0.01, bx));
      const cy = Math.max(g.y, Math.min(g.y + g.h - 0.01, by));
      const cell = cellAtGeo(g, cx, cy);
      if (cell) b.selectCells(press.anchor, cell.key);
      return;
    }
    if (press) return;
    const el = selected();
    const hover = el ? plusHoverFor(el, sx, sy) : null;
    const old = b.state.table.hover;
    if ((hover && (!old || old.kind !== hover.kind || old.after !== hover.after)) || (!hover && old)) {
      b.state.table.hover = hover;
      b.markOverlay();
    }
    const hit = el ? chromeAtFor(el, sx, sy, hover) : null;
    if (hit) {
      e.stopImmediatePropagation();
      over.style.cursor = hit.type === 'edge' ? 'col-resize' : 'pointer';
    }
  }

  function up(e) {
    const p = press;
    press = null;
    if (!p || e.pointerId !== p.id) return;
    const [sx, sy] = point(e);
    if (p.kind === 'edge') {
      e.stopImmediatePropagation();
      const shown = b.resizing(null);
      if (shown && sx !== p.sx) {
        b.apply([{ op: 'set', id: p.el.id, fields: { col_widths: shown.col_widths, w: shown.w, h: shown.h } }]);
      }
      return;
    }
    if (p.kind === 'range') { e.stopImmediatePropagation(); return; }
    // A click (no drag) on a cell of the table that was already selected
    // selects that cell; a double-click or typing edits it.
    if (Math.hypot(sx - p.sx, sy - p.sy) < 3 && selected()?.id === p.el.id) {
      if (b.editing(p.el.id, p.key)) return;
      if (b.selectCells) b.selectCells(p.key, p.key); else b.editCell(p.el.id, p.key);
    }
  }

  function dblclick(e) {
    if (b.tool() !== 'select' || !b.canEdit()) return;
    const [sx, sy] = point(e);
    const [bx, by] = toBoardPoint(sx, sy);
    const ids = [...b.store.all()].filter((x) => x.type === 'table' && !x.locked && !b.held.has(x.id));
    for (const el of ids) {
      const cell = cellAtGeo(b.geo(el), bx, by);
      if (!cell) continue;
      e.stopImmediatePropagation();
      if (!b.editing(el.id, cell.key)) b.editCell(el.id, cell.key);
      return;
    }
  }

  // Keys on the board area, ahead of select.js: Delete removes the selected
  // row or column, Escape lets it go. Answers true when it used the key.
  function key(e) {
    const part = b.state.table.part;
    if (!part || e.ctrlKey || e.metaKey || e.altKey) return false;
    const el = selected();
    if (!el) { b.state.table.part = null; return false; }
    if (e.key === 'Escape') { setPart(null); return true; }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (!canDelete(el, part.kind)) { b.toast(part.kind === 'row' ? 'table.lastRow' : 'table.lastCol'); return true; }
      const change = deleteChange(el, part.kind, part.id);
      setPart(null);
      b.apply([change, { op: 'set', id: el.id, fields: b.sized(tableAction(el, change)) }]);
      return true;
    }
    return false;
  }

  const toBoardPoint = (sx, sy) => {
    const cam = b.view.camera;
    return [cam.x + sx / cam.zoom, cam.y + sy / cam.zoom];
  };
  const chromeAtFor = (el, sx, sy, hover) => b.chrome(el, sx, sy, hover);
  const plusHoverFor = (el, sx, sy) => b.plusHover(el, sx, sy);
  const cellAtGeo = (geo, bx, by) => b.cellAt(geo, bx, by);

  over.addEventListener('pointerdown', down);
  over.addEventListener('pointermove', move);
  over.addEventListener('pointerup', up);
  over.addEventListener('dblclick', dblclick);
  const leave = () => { if (b.state.table.hover) { b.state.table.hover = null; b.markOverlay(); } };
  over.addEventListener('pointerleave', leave);
  return {
    key,
    destroy() {
      over.removeEventListener('pointerdown', down);
      over.removeEventListener('pointermove', move);
      over.removeEventListener('pointerup', up);
      over.removeEventListener('dblclick', dblclick);
      over.removeEventListener('pointerleave', leave);
    },
  };
}

// ---- a range of selected cells (copy, paste, clear, style) ----

// The row and column index of cell `key`, or null when it is gone.
export function cellIndex(el, key) {
  const [row, col] = splitKey(key);
  const r = el.row_ids.indexOf(row);
  const c = el.col_ids.indexOf(col);
  return r < 0 || c < 0 ? null : [r, c];
}

// The bounds {r0, c0, r1, c1} of the range from `anchor` to `focus`, or null.
export function rangeBounds(el, anchor, focus = anchor) {
  const a = cellIndex(el, anchor);
  const f = cellIndex(el, focus) || a;
  if (!a) return null;
  return { r0: Math.min(a[0], f[0]), c0: Math.min(a[1], f[1]), r1: Math.max(a[0], f[0]), c1: Math.max(a[1], f[1]) };
}

// The cell keys of the range, row by row.
export function rangeKeys(el, anchor, focus = anchor) {
  const b = rangeBounds(el, anchor, focus);
  if (!b) return [];
  const keys = [];
  for (let r = b.r0; r <= b.r1; r += 1) for (let c = b.c0; c <= b.c1; c += 1) keys.push(cellKey(el.row_ids[r], el.col_ids[c]));
  return keys;
}

// The cell `dr` rows and `dc` columns from `key`, kept inside the table.
export function stepCell(el, key, dr, dc) {
  const i = cellIndex(el, key);
  if (!i) return null;
  const r = Math.max(0, Math.min(el.row_ids.length - 1, i[0] + dr));
  const c = Math.max(0, Math.min(el.col_ids.length - 1, i[1] + dc));
  return cellKey(el.row_ids[r], el.col_ids[c]);
}

const cellPlain = (text) => (text && typeof text.s === 'string' ? text.s : '');

// The range as tab-separated values, as spreadsheets copy it: a cell with a
// tab, a line break or a quote is quoted, its quotes doubled.
export function rangeTsv(el, anchor, focus = anchor) {
  const b = rangeBounds(el, anchor, focus);
  if (!b) return '';
  const quote = (s) => (/[\t\n\r"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [];
  for (let r = b.r0; r <= b.r1; r += 1) {
    const row = [];
    for (let c = b.c0; c <= b.c1; c += 1) row.push(quote(cellPlain(el.cells?.[cellKey(el.row_ids[r], el.col_ids[c])])));
    lines.push(row.join('\t'));
  }
  return lines.join('\n');
}

// Tab-separated text (Google Sheets, Excel, a range copied here) as rows of
// strings. Quoted fields may hold tabs and line breaks. One trailing line
// break is dropped.
export function parseTsv(s) {
  s = String(s ?? '').replace(/\r\n?/g, '\n');
  if (s.endsWith('\n')) s = s.slice(0, -1);
  const rows = [[]];
  let cur = '';
  let i = 0;
  let quoted = false;
  let start = true;
  while (i < s.length) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cur += '"'; i += 2; continue; }
      if (ch === '"') { quoted = false; i += 1; continue; }
      cur += ch; i += 1; continue;
    }
    if (ch === '"' && start) { quoted = true; start = false; i += 1; continue; }
    if (ch === '\t') { rows[rows.length - 1].push(cur); cur = ''; start = true; i += 1; continue; }
    if (ch === '\n') { rows[rows.length - 1].push(cur); rows.push([]); cur = ''; start = true; i += 1; continue; }
    cur += ch; start = false; i += 1;
  }
  rows[rows.length - 1].push(cur);
  return rows;
}

// Pasting `grid` (rows of strings) into the table from the range's top-left
// cell. A single value fills the whole range, as spreadsheets do. Rows and
// columns are added past the edge, up to the limits. Answers {changes (the
// `table` inserts), el (the table after them), cells ({key: string}), anchor,
// focus} or null when nothing lands.
export function pastePlan(el, anchor, focus, grid) {
  const b = rangeBounds(el, anchor, focus);
  if (!b || !grid.length) return null;
  const single = grid.length === 1 && grid[0].length === 1;
  const nr = single ? b.r1 - b.r0 + 1 : grid.length;
  const nc = single ? b.c1 - b.c0 + 1 : Math.max(...grid.map((r) => r.length));
  const changes = [];
  let cur = el;
  while (cur.row_ids.length < Math.min(MAX_TABLE_ROWS, b.r0 + nr)) {
    const ch = insertChange(cur, 'row', cur.row_ids[cur.row_ids.length - 1]);
    changes.push(ch); cur = tableAction(cur, ch);
  }
  while (cur.col_ids.length < Math.min(MAX_TABLE_COLS, b.c0 + nc)) {
    const ch = insertChange(cur, 'col', cur.col_ids[cur.col_ids.length - 1]);
    changes.push(ch); cur = tableAction(cur, ch);
  }
  const cells = {};
  let lastR = b.r0; let lastC = b.c0;
  for (let i = 0; i < nr && b.r0 + i < cur.row_ids.length; i += 1) {
    for (let j = 0; j < nc && b.c0 + j < cur.col_ids.length; j += 1) {
      const v = single ? grid[0][0] : grid[i][j] ?? '';
      cells[cellKey(cur.row_ids[b.r0 + i], cur.col_ids[b.c0 + j])] = v;
      lastR = b.r0 + i; lastC = b.c0 + j;
    }
  }
  return {
    changes, el: cur, cells,
    anchor: cellKey(cur.row_ids[b.r0], cur.col_ids[b.c0]), focus: cellKey(cur.row_ids[lastR], cur.col_ids[lastC]),
  };
}
