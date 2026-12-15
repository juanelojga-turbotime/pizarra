// Alignment guides and snapping (whiteboard-product.md, 6.1 "Alignment guides").
// Pure functions on boxes {x, y, w, h} in board units: no store, no canvas.
//
// snapMove(box, cands, tol, prev) -> { dx, dy, guides, keep }
//   box:   the moving selection's union box, where the pointer puts it now
//   cands: the boxes it may line up with (snapCandidates)
//   tol:   snap distance in board units (SNAP_PX / zoom)
//   prev:  `keep` from the last move, so a snap holds a little longer (stick)
// guides: [{ kind: 'line', axis: 'x'|'y', at, from, to, marks: [..] }
//          | { kind: 'gap', axis, segs: [{ a, b, at }], size }]
//   An 'x' line is vertical (at = x); a gap on 'x' is measured along x.

const EPS = 0.5;

// The nearest `max` boxes to `around`, by distance between the boxes.
export function snapCandidates(boxes, around, max = 300) {
  const d = (b) => {
    const dx = Math.max(0, b.x - (around.x + around.w), around.x - (b.x + b.w));
    const dy = Math.max(0, b.y - (around.y + around.h), around.y - (b.y + b.h));
    return dx * dx + dy * dy;
  };
  const list = boxes.filter((b) => b && b.w >= 0 && b.h >= 0);
  if (list.length <= max) return list;
  return list.map((b) => [d(b), b]).sort((p, q) => p[0] - q[0]).slice(0, max).map(([, b]) => b);
}

export function unionBox(boxes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) {
    if (!b) continue;
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const A = {
  x: { p: 'x', s: 'w', q: 'y', t: 'h' },
  y: { p: 'y', s: 'h', q: 'x', t: 'w' },
};
// The three lines of a box on an axis: start, center, end. Rank 0 is an edge.
const lines = (b, ax) => [[b[ax.p], 0], [b[ax.p] + b[ax.s] / 2, 1], [b[ax.p] + b[ax.s], 0]];
const overlaps = (a, b, ax) => a[ax.q] < b[ax.q] + b[ax.t] && b[ax.q] < a[ax.q] + a[ax.t];

// The best offset on one axis: { off, rank, key } or null. Rank: 0 edge, 1 center, 2 gap.
function bestOnAxis(box, cands, tol, axis, prevKey, stick, movingLines) {
  const ax = A[axis];
  const mine = movingLines ?? lines(box, ax).map(([v, r], i) => [v, r, i]);
  let best = null;
  const consider = (off, rank, key) => {
    const limit = key === prevKey ? tol + stick : tol;
    if (Math.abs(off) > limit) return;
    if (!best) { best = { off, rank, key }; return; }
    // The held snap wins a tie; else the nearer; when about as near, the lower rank.
    const da = Math.abs(off), db = Math.abs(best.off);
    if (key === prevKey && da <= db + stick) { best = { off, rank, key }; return; }
    if (best.key === prevKey && db <= da + stick) return;
    if (da < db - EPS || (Math.abs(da - db) <= EPS && rank < best.rank)) best = { off, rank, key };
  };
  for (const c of cands) {
    for (const [v, r] of lines(c, ax)) {
      for (const [m, mr, i] of mine) {
        // Edge to edge or center to center only: an edge to a center reads as noise.
        if ((r === 1) !== (mr === 1)) continue;
        consider(v - m, r, `${axis}:l:${i}:${Math.round(v * 2)}`);
      }
    }
  }
  if (!movingLines) for (const g of gapOffers(box, cands, axis)) consider(g.off, 2, g.key);
  return best;
}

// Equal-gap offers along `axis` with the boxes in the same row (or column).
function gapOffers(box, cands, axis) {
  const ax = A[axis];
  const row = cands.filter((c) => overlaps(c, box, ax)).sort((a, b) => a[ax.p] - b[ax.p]);
  const lo = box[ax.p], hi = box[ax.p] + box[ax.s];
  const before = row.filter((c) => c[ax.p] + c[ax.s] <= lo + 1e-6 + box[ax.s] / 2 && c[ax.p] + c[ax.s] <= hi);
  const after = row.filter((c) => c[ax.p] >= lo - 1e-6 && c[ax.p] >= hi - box[ax.s] / 2);
  const left = before.reduce((m, c) => (!m || c[ax.p] + c[ax.s] > m[ax.p] + m[ax.s] ? c : m), null);
  const right = after.reduce((m, c) => (!m || c[ax.p] < m[ax.p] ? c : m), null);
  // Gaps that already exist between neighbours in the row.
  const gaps = [];
  for (let i = 0; i + 1 < row.length; i++) {
    const a = row[i], b = row[i + 1];
    const g = b[ax.p] - (a[ax.p] + a[ax.s]);
    if (g > 0) gaps.push(g);
  }
  const out = [];
  if (left && right) {
    const space = right[ax.p] - (left[ax.p] + left[ax.s]) - box[ax.s];
    if (space > 0) out.push({ off: left[ax.p] + left[ax.s] + space / 2 - lo, key: `${axis}:g:mid` });
  }
  for (const g of gaps) {
    if (left) out.push({ off: left[ax.p] + left[ax.s] + g - lo, key: `${axis}:g:l:${Math.round(g)}` });
    if (right) out.push({ off: right[ax.p] - g - hi, key: `${axis}:g:r:${Math.round(g)}` });
  }
  return out;
}

// The guides for a box that has snapped: every line that now matches exactly,
// drawn to the farthest box on it, and the equal gaps on each axis.
export function guidesFor(box, cands, axes = { x: true, y: true }) {
  const guides = [];
  for (const axis of ['x', 'y']) {
    if (!axes[axis]) continue;
    const ax = A[axis];
    for (const [m, mr] of lines(box, ax)) {
      const hit = cands.filter((c) => lines(c, ax).some(([v, r]) => (r === 1) === (mr === 1) && Math.abs(v - m) < 0.01));
      if (!hit.length) continue;
      let from = box[ax.q], to = box[ax.q] + box[ax.t];
      const marks = [box[ax.q], box[ax.q] + box[ax.t]];
      for (const c of hit) {
        from = Math.min(from, c[ax.q]); to = Math.max(to, c[ax.q] + c[ax.t]);
        marks.push(c[ax.q], c[ax.q] + c[ax.t]);
      }
      guides.push({ kind: 'line', axis, at: m, from, to, marks });
    }
    const g = gapGuide(box, cands, axis);
    if (g) guides.push(g);
  }
  return guides;
}

// FigJam-style: at most one guide per axis, the one for the snap that won.
// `keys` = { x, y } snap keys from bestOnAxis ('a:l:i:2v', 'a:g:..', 'a:s:..').
export function oneGuidePerAxis(guides, keys = {}) {
  const out = [];
  for (const axis of ['x', 'y']) {
    const mine = guides.filter((g) => g.axis === axis);
    if (!mine.length) continue;
    const key = keys[axis] || '';
    const kind = key.includes(':g:') ? 'gap' : key.includes(':s:') ? 'size' : 'line';
    let pick = null;
    if (kind === 'line') {
      const at = Number(key.split(':').pop()) / 2;
      // Only the line the snap aimed at (the key holds it to half a unit), never
      // another edge that happens to line up (a resize pushed off its line).
      pick = mine.find((g) => g.kind === 'line' && Math.abs(g.at - at) <= 0.26) || null;
    } else pick = mine.find((g) => g.kind === kind) || null;
    // No guide for the snap that won: show none rather than another line.
    if (pick) out.push(pick);
  }
  return out;
}

function gapGuide(box, cands, axis) {
  const ax = A[axis];
  const row = [...cands.filter((c) => overlaps(c, box, ax)), box].sort((a, b) => a[ax.p] - b[ax.p]);
  const i = row.indexOf(box);
  const gapOf = (a, b) => b[ax.p] - (a[ax.p] + a[ax.s]);
  const mid = (a, b) => (Math.max(a[ax.q], b[ax.q]) + Math.min(a[ax.q] + a[ax.t], b[ax.q] + b[ax.t])) / 2;
  const seg = (a, b) => ({ a: a[ax.p] + a[ax.s], b: b[ax.p], at: mid(a, b) });
  const mine = [];
  if (i > 0 && gapOf(row[i - 1], box) > 0) mine.push([row[i - 1], box]);
  if (i + 1 < row.length && gapOf(box, row[i + 1]) > 0) mine.push([box, row[i + 1]]);
  for (const [a, b] of mine) {
    const g = gapOf(a, b);
    const same = [];
    for (let j = 0; j + 1 < row.length; j++) {
      const p = row[j], q = row[j + 1];
      if (p === box || q === box) continue;
      if (Math.abs(gapOf(p, q) - g) < 0.01) same.push(seg(p, q));
    }
    // Centered between two: both sides match.
    if (mine.length === 2 && Math.abs(gapOf(...mine[0]) - gapOf(...mine[1])) < 0.01) {
      return { kind: 'gap', axis, size: g, segs: mine.map(([p, q]) => seg(p, q)) };
    }
    if (same.length) return { kind: 'gap', axis, size: g, segs: [seg(a, b), ...same] };
  }
  return null;
}

export function snapMove(box, cands, tol, prev = null, stick = 0) {
  const snap = {
    x: bestOnAxis(box, cands, tol, 'x', prev?.x, stick),
    y: bestOnAxis(box, cands, tol, 'y', prev?.y, stick),
  };
  // A drop rounds positions to whole units (board.js moved()), so a snap lands
  // on a whole unit too, and the guides are drawn from where it will land.
  const place = () => {
    const dx = snap.x ? Math.round(box.x + snap.x.off) - box.x : 0;
    const dy = snap.y ? Math.round(box.y + snap.y.off) - box.y : 0;
    const moved = { x: box.x + dx, y: box.y + dy, w: box.w, h: box.h };
    const keep = { x: snap.x?.key ?? null, y: snap.y?.key ?? null };
    const guides = snap.x || snap.y ? oneGuidePerAxis(guidesFor(moved, cands, { x: !!snap.x, y: !!snap.y }), keep) : [];
    return { dx, dy, guides, keep };
  };
  let r = place();
  // Every snap shows its guide: a line that rounding leaves off a whole unit
  // (an odd width's centre, a text box's edge) is not snapped to at all.
  let dropped = false;
  for (const axis of ['x', 'y']) {
    if (snap[axis] && !r.guides.some((g) => g.axis === axis)) { snap[axis] = null; dropped = true; }
  }
  if (dropped) r = place();
  return r;
}

// The offset a drag shows and drops at: the pointer's (`raw`) plus the snap's.
// An Alt-drag copy that the snap would put back exactly on its originals
// follows the pointer instead, with no guide, so it is shown where it will be
// made. Returns { dx, dy, guides, keep }.
export function dragOffset(raw, s, copy) {
  const dx = raw[0] + (s?.dx || 0), dy = raw[1] + (s?.dy || 0);
  if (!s || (copy && !dx && !dy && (raw[0] || raw[1]))) return { dx: raw[0], dy: raw[1], guides: [], keep: null };
  return { dx, dy, guides: s.guides, keep: s.keep };
}

// Resize: only the edges being dragged snap. `edges` = { x: 'start'|'end'|null, y: ... }
// for the resized box `box`; returns offsets to add to those edges, and guides.
export function snapResize(box, cands, tol, edges, prev = null, stick = 0) {
  const out = { dx: 0, dy: 0, keep: { x: null, y: null } };
  const snapped = { x: false, y: false };
  for (const axis of ['x', 'y']) {
    const side = edges[axis];
    if (!side) continue;
    const ax = A[axis];
    const v = side === 'start' ? box[ax.p] : box[ax.p] + box[ax.s];
    let best = bestOnAxis(box, cands, tol, axis, prev?.[axis], stick, [[v, 0, side]]);
    // Same size as a neighbour.
    for (const c of cands) {
      const off = side === 'end' ? c[ax.s] - box[ax.s] : box[ax.s] - c[ax.s];
      const key = `${axis}:s:${Math.round(c[ax.s])}`;
      const limit = key === prev?.[axis] ? tol + stick : tol;
      if (Math.abs(off) <= limit && (!best || Math.abs(off) < Math.abs(best.off) - EPS)) best = { off, rank: 1, key };
    }
    if (best) { out[`d${axis}`] = best.off; out.keep[axis] = best.key; snapped[axis] = true; }
  }
  const moved = { ...box };
  if (edges.x === 'start') { moved.x += out.dx; moved.w -= out.dx; } else if (edges.x === 'end') moved.w += out.dx;
  if (edges.y === 'start') { moved.y += out.dy; moved.h -= out.dy; } else if (edges.y === 'end') moved.h += out.dy;
  return { ...out, guides: resizeGuides(moved, cands, out.keep), box: moved };
}

// The guides for a resized box, from where it really is (after its own minimum
// size, text height and rounding): only lines and sizes it matches exactly.
// `keep` = the snap keys from snapResize; an axis with no key shows no guide.
export function resizeGuides(box, cands, keep) {
  const snapped = { x: !!keep?.x, y: !!keep?.y };
  const guides = guidesFor(box, cands, snapped).filter((g) => g.kind === 'line');
  for (const axis of ['x', 'y']) {
    if (!snapped[axis] || !keep[axis].includes(':s:')) continue;
    const ax = A[axis];
    const c = cands.find((c) => Math.abs(c[ax.s] - box[ax.s]) < 0.01);
    if (c) guides.push({ kind: 'size', axis, size: box[ax.s], boxes: [box, c] });
  }
  return oneGuidePerAxis(guides, keep);
}
