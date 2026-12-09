// Where an arrow runs (whiteboard-frontend.md, section 9, "Arrows"): its two ends,
// the anchors on the sides of an element, and the route of a straight or an
// elbow arrow. Pure geometry in board units; no DOM, so `node --test` runs it.
//
// An end is attached ({id, anchor}) or free ({point}). An attached end sits on
// the middle of one side of its element's drawn box, worked out at draw time,
// so moving or resizing the element sends no change to its arrows. Without an
// anchor, the side facing the other end is used.
import { ARROW_GAP } from '../limits.js';

export const ANCHORS = ['top', 'right', 'bottom', 'left'];
const DIRS = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };

export const centre = (box) => [box.x + box.w / 2, box.y + box.h / 2];

export function anchorPoint(box, anchor) {
  const [cx, cy] = centre(box);
  if (anchor === 'top') return [cx, box.y];
  if (anchor === 'bottom') return [cx, box.y + box.h];
  if (anchor === 'left') return [box.x, cy];
  return [box.x + box.w, cy];
}

// The side of `box` that faces the point `toward` (backend/core/changes.py has
// the same rule, for the free end it leaves when an element is deleted).
export function facing(box, toward) {
  const [cx, cy] = centre(box);
  const dx = toward[0] - cx;
  const dy = toward[1] - cy;
  if (Math.abs(dx) * box.h >= Math.abs(dy) * box.w) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
}

// The anchor of `box` nearest the board point (x, y).
export function nearestAnchor(box, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const a of ANCHORS) {
    const [ax, ay] = anchorPoint(box, a);
    const d = Math.hypot(ax - x, ay - y);
    if (d < bestD) { best = a; bestD = d; }
  }
  return best;
}

// An arrow's two ends, each as {pt, dir, box, anchor}: dir is the way out of
// the element (null for a free end). boxOf(id) answers the drawn box of a live
// element, or null. Answers null when an attached end's element is missing.
export function arrowEnds(el, boxOf) {
  const raw = {};
  for (const end of ['from', 'to']) {
    const id = el[`${end}_id`];
    if (id) {
      const box = boxOf(id);
      if (!box) return null;
      raw[end] = { box, anchor: el[`${end}_anchor`] || null };
    } else {
      const p = el[`${end}_point`];
      if (!Array.isArray(p)) return null;
      raw[end] = { pt: p };
    }
  }
  const ref = (r) => r.pt || centre(r.box);
  const out = {};
  for (const [end, other] of [['from', 'to'], ['to', 'from']]) {
    const r = raw[end];
    if (r.pt) { out[end] = { pt: r.pt, dir: null, box: null, anchor: null }; continue; }
    const anchor = r.anchor || facing(r.box, ref(raw[other]));
    out[end] = { pt: anchorPoint(r.box, anchor), dir: DIRS[anchor], box: r.box, anchor };
  }
  return out;
}

// The route of an arrow, as a list of points from its `from` end to its `to`
// end, or null when an end is missing.
export function routeOf(el, boxOf, gap = ARROW_GAP) {
  const ends = arrowEnds(el, boxOf);
  if (!ends) return null;
  if (el.style !== 'elbow') return [ends.from.pt, ends.to.pt];
  return elbowRoute(ends.from, ends.to, gap);
}

const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;

// Drops repeated points and points in the middle of a straight run.
export function simplify(points) {
  const out = [];
  for (const p of points) {
    if (out.length && same(out[out.length - 1], p)) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const straight = (a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1]);
      const sameWay = (b[0] - a[0]) * (p[0] - b[0]) + (b[1] - a[1]) * (p[1] - b[1]) > 0;
      if (straight && sameWay) { out[out.length - 1] = p; continue; }
    }
    out.push(p);
  }
  return out;
}

// Whether the segment a-b passes through the inside of `box` (its border does
// not count, so a route may run along a side).
function crosses(a, b, box) {
  if (!box) return false;
  const e = 0.5;
  const x0 = box.x + e, x1 = box.x + box.w - e, y0 = box.y + e, y1 = box.y + box.h - e;
  if (a[1] === b[1]) {
    const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
    return a[1] > y0 && a[1] < y1 && hi > x0 && lo < x1;
  }
  const lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
  return a[0] > x0 && a[0] < x1 && hi > y0 && lo < y1;
}

function cost(points, boxes) {
  let len = 0;
  let bad = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    len += Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    for (const box of boxes) if (crosses(a, b, box)) bad += 1e6;
    if (i >= 2) {
      const p = points[i - 2];
      // A turn back on itself.
      if ((a[0] - p[0]) * (b[0] - a[0]) + (a[1] - p[1]) * (b[1] - a[1]) < 0) bad += 1e5;
    }
  }
  return bad + len + 20 * (points.length - 2);
}

// An elbow route: out of each attached end by `gap`, then 1 to 3 right-angle
// segments between the two, the cheapest that does not cut through either end
// element (whiteboard-frontend.md, decision 11: other elements may be crossed).
export function elbowRoute(from, to, gap = ARROW_GAP) {
  const step = (e) => (e.dir ? [e.pt[0] + e.dir[0] * gap, e.pt[1] + e.dir[1] * gap] : e.pt);
  const s = step(from);
  const t = step(to);
  const boxes = [from.box, to.box].filter(Boolean);
  const xs = [(s[0] + t[0]) / 2];
  const ys = [(s[1] + t[1]) / 2];
  const all = [...boxes, { x: s[0], y: s[1], w: 0, h: 0 }, { x: t[0], y: t[1], w: 0, h: 0 }];
  xs.push(Math.min(...all.map((b) => b.x)) - gap, Math.max(...all.map((b) => b.x + b.w)) + gap);
  ys.push(Math.min(...all.map((b) => b.y)) - gap, Math.max(...all.map((b) => b.y + b.h)) + gap);
  const middles = [
    [[t[0], s[1]]],
    [[s[0], t[1]]],
    ...xs.map((x) => [[x, s[1]], [x, t[1]]]),
    ...ys.map((y) => [[s[0], y], [t[0], y]]),
  ];
  let best = null;
  let bestCost = Infinity;
  for (const mid of middles) {
    const pts = simplify([from.pt, s, ...mid, t, to.pt]);
    const c = cost(pts, boxes);
    if (c < bestCost) { best = pts; bestCost = c; }
  }
  return best;
}

export function routeLength(points) {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return len;
}

// The point half way along the route: where the label sits.
export function midPoint(points) {
  let left = routeLength(points) / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d >= left && d > 0) return [a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d];
    left -= d;
  }
  return points[points.length - 1];
}

// The distance from board point (x, y) to the route.
export function distToRoute(points, x, y) {
  // A route of one point (both free ends on the same spot) is still hit there.
  let best = points.length === 1 ? Math.hypot(x - points[0][0], y - points[0][1]) : Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const k = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - (ax + k * dx), y - (ay + k * dy)));
  }
  return best;
}

// The box around the route.
export function routeBox(points) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
