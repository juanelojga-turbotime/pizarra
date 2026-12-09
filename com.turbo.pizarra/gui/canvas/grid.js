// A uniform grid over board space, for culling and hit testing
// (whiteboard-frontend.md, section 9). Each id sits in every cell its box touches.
// No DOM here.
import { GRID_CELL } from '../limits.js';

export class SpatialGrid {
  constructor(cell = GRID_CELL) {
    this.cell = cell;
    this.cells = new Map();   // "cx,cy" -> Set of ids
    this.boxes = new Map();   // id -> box
  }

  keys(box) {
    const c = this.cell;
    const x0 = Math.floor(box.x / c), x1 = Math.floor((box.x + box.w) / c);
    const y0 = Math.floor(box.y / c), y1 = Math.floor((box.y + box.h) / c);
    const out = [];
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) out.push(`${cx},${cy}`);
    return out;
  }

  set(id, box) {
    this.delete(id);
    this.boxes.set(id, box);
    for (const k of this.keys(box)) {
      let s = this.cells.get(k);
      if (!s) this.cells.set(k, (s = new Set()));
      s.add(id);
    }
  }

  delete(id) {
    const box = this.boxes.get(id);
    if (!box) return;
    for (const k of this.keys(box)) {
      const s = this.cells.get(k);
      if (!s) continue;
      s.delete(id);
      if (!s.size) this.cells.delete(k);
    }
    this.boxes.delete(id);
  }

  clear() {
    this.cells.clear();
    this.boxes.clear();
  }

  get size() {
    return this.boxes.size;
  }

  // Ids whose box touches `rect`.
  query(rect) {
    const out = new Set();
    for (const k of this.keys(rect)) {
      for (const id of this.cells.get(k) || []) {
        const b = this.boxes.get(id);
        if (b.x <= rect.x + rect.w && rect.x <= b.x + b.w && b.y <= rect.y + rect.h && rect.y <= b.y + b.h) out.add(id);
      }
    }
    return out;
  }
}
