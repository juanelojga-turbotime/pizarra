// Line breaking and measuring (whiteboard-frontend.md, section 11, "Line
// breaking"). The same rules as the editor's CSS (white-space: pre-wrap;
// overflow-wrap: anywhere): break at spaces, keep explicit new lines, and break
// a word longer than the line anywhere. Bold runs are measured in bold; a list
// line is indented by LIST_INDENT per level (scaled with the font size) and its
// marker sits in the indent. Measuring is passed in; tests pass a stub. No DOM.
import { LIST_INDENT, STICKY_FONT } from '../limits.js';
import { normalize, listLabels, lineStarts } from './model.js';

// Breaks one paragraph. measure(i, j) is the width of para[i:j]. Answers
// [start, end] pairs, without the spaces that hang at the end of a line.
export function breakOffsets(para, width, measure) {
  if (!para) return [[0, 0]];
  const out = [];
  const isSpace = (i, j) => /^\s+$/.test(para.slice(i, j));
  const trimEnd = (a, b) => { let e = b; while (e > a && /\s/.test(para[e - 1])) e--; return e; };
  let ls = -1; // the line so far is para[ls:le]; -1 while it is empty
  let le = -1;
  for (const m of para.matchAll(/\s+|\S+/g)) {
    const ts = m.index;
    const te = ts + m[0].length;
    const start = ls < 0 ? ts : ls;
    // Spaces at the end of a line hang over, as in the editor.
    if (measure(start, te) <= width || isSpace(ts, te)) { ls = start; le = te; continue; }
    if (ls >= 0) out.push([ls, trimEnd(ls, le)]);
    // A word longer than the line breaks anywhere.
    let ws = ts;
    while (measure(ws, te) > width && te - ws > 1) {
      let cut = ws + 1;
      while (cut < te && measure(ws, cut + 1) <= width) cut++;
      out.push([ws, cut]);
      ws = cut;
    }
    ls = ws;
    le = te;
  }
  out.push([ls, trimEnd(ls, le)]);
  return out;
}

// Plain strings, as step 3 had them: measure(str) answers a width.
export function breakLines(s, width, measure) {
  const lines = [];
  for (const para of String(s).split('\n')) {
    for (const [a, b] of breakOffsets(para, width, (i, j) => measure(para.slice(i, j)))) lines.push(para.slice(a, b));
  }
  return lines;
}

// The fonts of a text at one size: CSS font strings for the canvas.
export function fontsFor(size, family) {
  return { size, regular: `${size}px ${family}`, bold: `700 ${size}px ${family}` };
}

export const indentFor = (size) => (LIST_INDENT * size) / STICKY_FONT;

// Lays a text object out in `width` (Infinity for a box that grows sideways).
// measureFor(font) answers measure(str). Answers {lines, width}: each line has
// `runs` [{text, start, end, bold, href, x, w}], `x` (its indent), `w` (from 0 to
// the end of its text), `para` and, on the first line of a list item, `label`.
export function layoutText(text, width, fonts, measureFor) {
  const t = normalize(text);
  const reg = measureFor(fonts.regular);
  const bold = measureFor(fonts.bold);
  const boldRanges = t.marks.filter((m) => m.bold).map((m) => m.bold);
  const linkRanges = t.marks.filter((m) => m.link);
  const labels = listLabels(t);
  const starts = lineStarts(t.s);
  const step = indentFor(fonts.size);
  const lines = [];
  let maxW = 0;
  starts.forEach((p0, pi) => {
    const p1 = pi + 1 < starts.length ? starts[pi + 1] - 1 : t.s.length;
    const para = t.s.slice(p0, p1);
    // Cut points where bold or a link starts or ends, inside this paragraph.
    const cuts = new Set([0, para.length]);
    for (const [a, b] of boldRanges) { cuts.add(a - p0); cuts.add(b - p0); }
    for (const l of linkRanges) { cuts.add(l.link[0] - p0); cuts.add(l.link[1] - p0); }
    const edges = [...cuts].filter((c) => c >= 0 && c <= para.length).sort((x, y) => x - y);
    const isBold = (i) => boldRanges.some(([a, b]) => a <= p0 + i && p0 + i < b);
    const hrefAt = (i) => linkRanges.find((l) => l.link[0] <= p0 + i && p0 + i < l.link[1])?.href || null;
    const segs = (i, j) => {
      const out = [];
      for (let k = 0; k < edges.length - 1; k++) {
        const a = Math.max(i, edges[k]);
        const b = Math.min(j, edges[k + 1]);
        if (a < b) out.push([a, b]);
      }
      return out;
    };
    const measure = (i, j) => segs(i, j).reduce((w, [a, b]) => w + (isBold(a) ? bold : reg)(para.slice(a, b)), 0);
    const lab = labels[pi];
    const x = lab ? step * lab.level : 0;
    const avail = Math.max(1, width - x);
    breakOffsets(para, avail, measure).forEach(([a, b], k) => {
      let rx = 0;
      const runs = segs(a, b).map(([i, j]) => {
        const run = { text: para.slice(i, j), start: p0 + i, end: p0 + j, bold: isBold(i), href: hrefAt(i), x: rx };
        run.w = (run.bold ? bold : reg)(run.text);
        rx += run.w;
        return run;
      });
      const line = { runs, x, w: x + rx, para: pi, start: p0 + a, end: p0 + b };
      if (lab && k === 0) { line.label = lab.label; line.labelX = step * (lab.level - 1); }
      maxW = Math.max(maxW, line.w);
      lines.push(line);
    });
  });
  return { lines, width: maxW };
}

// A cache of layouts per element, dropped when its text, width or font changes.
export function makeLayoutCache(measureFor) {
  const cache = new Map();
  const keyOf = (text) => (typeof text === 'string' ? text : JSON.stringify(text));
  return {
    // Plain lines of a string (kept for step 3's callers and the tests).
    lines(id, s, width, font) {
      const hit = cache.get(`p:${id}`);
      if (hit && hit.s === s && hit.width === width && hit.font === font) return hit.lines;
      const lines = breakLines(s, width, measureFor(font));
      cache.set(`p:${id}`, { s, width, font, lines });
      return lines;
    },
    // Two layouts are kept per element, newest first: while it is edited or
    // resized, the live and the stored version are both asked for each frame.
    layout(id, text, width, fonts) {
      const list = cache.get(id) || [];
      const same = (e) => e.width === width && e.font === fonts.regular;
      let hit = list.find((e) => same(e) && e.text === text);
      if (!hit) {
        const key = keyOf(text);
        hit = list.find((e) => same(e) && e.key === key);
        if (hit) hit.text = text;
      }
      if (hit) {
        if (list[0] !== hit) cache.set(id, [hit, ...list.filter((e) => e !== hit)]);
        return hit.result;
      }
      const result = layoutText(text, width, fonts, measureFor);
      cache.set(id, [{ text, key: keyOf(text), width, font: fonts.regular, result }, ...list].slice(0, 2));
      return result;
    },
    forget(id) { cache.delete(id); cache.delete(`p:${id}`); },
    clear() { cache.clear(); },
  };
}
