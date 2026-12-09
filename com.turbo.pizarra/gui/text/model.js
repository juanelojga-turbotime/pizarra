// The text object of an element (whiteboard-backend.md, section 6): {s, marks}.
// A mark is {bold: [start, end]}, {link: [start, end], href} or
// {line, list: 'bullet' | 'number', level: 1..3}. Every function here is pure and
// answers a new text object; nothing touches the DOM (whiteboard-frontend.md,
// section 11). The numbers of a numbered list are worked out, never stored.
import { MAX_TEXT, MAX_HREF } from '../limits.js';

export const EMPTY = Object.freeze({ s: '', marks: [] });
export const LINK_PREFIXES = ['http://', 'https://', 'mailto:'];
export const MAX_LEVEL = 3;

export function textOf(text) {
  return text && typeof text.s === 'string' ? text.s : '';
}

// s cut to MAX_TEXT UTF-16 units, never between the two halves of an emoji:
// half an emoji is not valid text and the server refuses it.
export function cutText(s) {
  if (s.length <= MAX_TEXT) return s;
  const c = s.charCodeAt(MAX_TEXT - 1);
  return s.slice(0, c >= 0xd800 && c <= 0xdbff ? MAX_TEXT - 1 : MAX_TEXT);
}

export function plain(s) {
  return { s: cutText(String(s ?? '')), marks: [] };
}

export function validHref(href) {
  const h = String(href || '').trim();
  return h.length > 0 && h.length <= MAX_HREF && LINK_PREFIXES.some((p) => h.toLowerCase().startsWith(p));
}

// The address a person typed, made into a link address: "pana.com" becomes
// "https://pana.com". Answers null when it cannot be one.
export function toHref(typed) {
  let h = String(typed || '').trim();
  if (!h) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(h)) h = h.includes('@') && !h.includes('/') ? `mailto:${h}` : `https://${h}`;
  return validHref(h) ? h : null;
}

// Where each line starts in s.
export function lineStarts(s) {
  const out = [0];
  for (let i = 0; i < s.length; i++) if (s[i] === '\n') out.push(i + 1);
  return out;
}

export function lineAt(s, offset) {
  let n = 0;
  for (let i = 0; i < offset && i < s.length; i++) if (s[i] === '\n') n++;
  return n;
}

const marksOf = (text) => (text && Array.isArray(text.marks) ? text.marks : []);
const bolds = (text) => marksOf(text).filter((m) => m.bold).map((m) => m.bold.slice());
const links = (text) => marksOf(text).filter((m) => m.link).map((m) => ({ link: m.link.slice(), href: m.href }));
const lineMarks = (text) => marksOf(text).filter((m) => 'line' in m).map((m) => ({ ...m }));

// One spelling for every text: bold ranges merged and sorted, empty ranges and
// list marks past the last line dropped, one list mark per line, links that
// overlap cut so the later one wins.
export function normalize(text) {
  const s = textOf(text);
  const n = s.length;
  const clamp = ([a, b]) => [Math.max(0, Math.min(n, a)), Math.max(0, Math.min(n, b))];
  const b = bolds(text).map(clamp).filter(([x, y]) => x < y).sort((p, q) => p[0] - q[0]);
  const merged = [];
  for (const r of b) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push(r);
  }
  let ls = [];
  for (const l of links(text)) {
    const [x, y] = clamp(l.link);
    if (x >= y || !validHref(l.href)) continue;
    ls = cutRanges(ls, x, y);
    ls.push({ link: [x, y], href: String(l.href).trim() }); // the server takes no spaces around it
  }
  ls.sort((p, q) => p.link[0] - q.link[0]);
  const lineCount = lineStarts(s).length;
  const byLine = new Map();
  for (const m of lineMarks(text)) {
    if (!Number.isInteger(m.line) || m.line < 0 || m.line >= lineCount) continue;
    if (m.list !== 'bullet' && m.list !== 'number') continue;
    byLine.set(m.line, { line: m.line, list: m.list, level: Math.max(1, Math.min(MAX_LEVEL, m.level | 0 || 1)) });
  }
  const lm = [...byLine.values()].sort((p, q) => p.line - q.line);
  return { s, marks: [...merged.map((r) => ({ bold: r })), ...ls, ...lm] };
}

// Links with the part from a to b taken out.
function cutRanges(ls, a, b) {
  const out = [];
  for (const l of ls) {
    const [x, y] = l.link;
    if (y <= a || x >= b) { out.push(l); continue; }
    if (x < a) out.push({ link: [x, a], href: l.href });
    if (y > b) out.push({ link: [b, y], href: l.href });
  }
  return out;
}

export function sameText(a, b) {
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}

// Replace s[start:end] with `insert`. Bold and link ranges move with the edit
// (text typed at their end does not join them); list marks move with their
// lines; lines that the edit joins keep the mark of the first one.
export function replaceRange(text, start, end, insert) {
  const s = textOf(text);
  const a = Math.max(0, Math.min(start, s.length));
  const b = Math.max(a, Math.min(end, s.length));
  const ins = String(insert ?? '');
  const next = cutText(s.slice(0, a) + ins + s.slice(b));
  const delta = ins.length - (b - a);
  const mapStart = (p) => (p < a ? p : p >= b ? p + delta : a + ins.length);
  const mapEnd = (p) => (p <= a ? p : p >= b ? p + delta : a);
  const startLine = lineAt(s, a);
  const endLine = lineAt(s, b);
  const added = (ins.match(/\n/g) || []).length;
  const marks = [];
  for (const m of marksOf(text)) {
    if (m.bold) marks.push({ bold: [mapStart(m.bold[0]), mapEnd(m.bold[1])] });
    else if (m.link) marks.push({ link: [mapStart(m.link[0]), mapEnd(m.link[1])], href: m.href });
    else if ('line' in m) {
      if (m.line <= startLine) marks.push({ ...m });
      else if (m.line > endLine) marks.push({ ...m, line: m.line - (endLine - startLine) + added });
    }
  }
  return normalize({ s: next, marks });
}

// Whether every character from a to b is bold.
export function isBold(text, a, b) {
  if (a >= b) return false;
  const rs = normalize(text).marks.filter((m) => m.bold);
  return rs.some((m) => m.bold[0] <= a && m.bold[1] >= b);
}

// Bold on for a..b, or off when all of it is bold already.
export function toggleBold(text, a, b) {
  if (a >= b) return normalize(text);
  const t = normalize(text);
  const others = t.marks.filter((m) => !m.bold);
  let rs = t.marks.filter((m) => m.bold).map((m) => ({ link: m.bold, href: 'x' }));
  if (isBold(t, a, b)) rs = cutRanges(rs, a, b);
  else rs.push({ link: [a, b], href: 'x' });
  return normalize({ s: t.s, marks: [...rs.map((r) => ({ bold: r.link })), ...others] });
}

// The link at a character, or null.
export function linkAt(text, offset) {
  return normalize(text).marks.find((m) => m.link && m.link[0] <= offset && offset < m.link[1]) || null;
}

// a..b becomes a link to href. An address that is not a link changes nothing.
export function setLink(text, a, b, href) {
  const t = normalize(text);
  if (a >= b || !validHref(href)) return t;
  const ls = cutRanges(t.marks.filter((m) => m.link), a, b);
  ls.push({ link: [a, b], href: href.trim() });
  return normalize({ s: t.s, marks: [...t.marks.filter((m) => !m.link), ...ls] });
}

export function removeLink(text, a, b) {
  const t = normalize(text);
  const ls = cutRanges(t.marks.filter((m) => m.link), a, b);
  return normalize({ s: t.s, marks: [...t.marks.filter((m) => !m.link), ...ls] });
}

// The list mark of a line, or null.
export function listOf(text, line) {
  return marksOf(text).find((m) => 'line' in m && m.line === line) || null;
}

// The lines a..b touches.
export function linesIn(text, a, b) {
  const s = textOf(text);
  const out = [];
  for (let l = lineAt(s, a); l <= lineAt(s, b); l++) out.push(l);
  return out;
}

function withLines(text, lines, fn) {
  const t = normalize(text);
  const set = new Set(lines);
  const keep = t.marks.filter((m) => !('line' in m) || !set.has(m.line));
  const changed = [];
  for (const l of set) {
    const m = fn(l, listOf(t, l));
    if (m) changed.push({ line: l, list: m.list, level: m.level });
  }
  return normalize({ s: t.s, marks: [...keep, ...changed] });
}

// The bar's list buttons: when every line is already that kind of list the
// lines go back to plain text, otherwise they all become that kind, keeping
// their levels.
export function toggleList(text, lines, kind) {
  const all = lines.every((l) => listOf(text, l)?.list === kind);
  return withLines(text, lines, (l, m) => (all ? null : { list: kind, level: m ? m.level : 1 }));
}

// Indent (+1) or outdent (-1) list lines; plain lines do not move. Outdent at
// level 1 ends the list.
export function indent(text, lines, by) {
  return withLines(text, lines, (l, m) => {
    if (!m) return null;
    const level = m.level + by;
    if (level < 1) return null;
    return { list: m.list, level: Math.min(MAX_LEVEL, level) };
  });
}

// Enter at a..b. A list line goes on as a list; Enter on an empty list line
// ends the list instead of adding a line. Answers {text, caret}.
export function splitLine(text, a, b) {
  const t = normalize(text);
  const line = lineAt(t.s, a);
  const mark = listOf(t, line);
  const starts = lineStarts(t.s);
  const lineEnd = line + 1 < starts.length ? starts[line + 1] - 1 : t.s.length;
  if (mark && a === b && starts[line] === lineEnd) {
    return { text: withLines(t, [line], () => null), caret: a };
  }
  let next = replaceRange(t, a, b, '\n');
  if (mark) {
    next = normalize({ s: next.s, marks: [...next.marks.filter((m) => !('line' in m && m.line === line + 1)),
      { line: line + 1, list: mark.list, level: mark.level }] });
  }
  return { text: next, caret: a + 1 };
}

// Paste `frag` (a text object) over a..b. Its bold and links keep their place;
// its list lines land on the lines they arrive on. The first line keeps its
// own list mark when it has one.
export function insertText(text, a, b, frag) {
  const t = normalize(text);
  const f = normalize(frag);
  let next = replaceRange(t, a, b, f.s);
  const line0 = lineAt(next.s, a);
  const marks = [...next.marks];
  for (const m of f.marks) {
    if (m.bold) marks.push({ bold: [m.bold[0] + a, m.bold[1] + a] });
    else if (m.link) marks.push({ link: [m.link[0] + a, m.link[1] + a], href: m.href });
    else if (m.line === 0) { if (!listOf(next, line0)) marks.push({ ...m, line: line0 }); }
    else marks.push({ ...m, line: line0 + m.line });
  }
  next = normalize({ s: next.s, marks });
  return { text: next, caret: Math.min(next.s.length, a + f.s.length) };
}

const ROMAN = [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
function roman(n) {
  let out = '';
  let left = n;
  for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], ...ROMAN]) {
    while (left >= v) { out += r; left -= v; }
  }
  return out;
}
function letters(n) {
  let out = '';
  let left = n;
  while (left > 0) { left -= 1; out = String.fromCharCode(97 + (left % 26)) + out; left = Math.floor(left / 26); }
  return out;
}
const BULLETS = ['•', '◦', '▪'];

// The marker drawn before a list item with this count at this level.
export function marker(list, level, count) {
  if (list === 'bullet') return BULLETS[level - 1] || '•';
  if (level === 1) return `${count}.`;
  if (level === 2) return `${letters(count)}.`;
  return `${roman(count)}.`;
}

// The marker of every line (null for plain lines): numbered lists count 1, 2, 3
// at level 1, a, b, c at level 2 and i, ii, iii at level 3. A plain line, a
// change of list kind at a level, or a line at a lower level restarts the count.
export function listLabels(text) {
  const t = normalize(text);
  const count = lineStarts(t.s).length;
  const byLine = new Map(t.marks.filter((m) => 'line' in m).map((m) => [m.line, m]));
  const counters = [0, 0, 0, 0];
  const kinds = [null, null, null, null];
  const out = [];
  for (let l = 0; l < count; l++) {
    const m = byLine.get(l);
    if (!m) { counters.fill(0); kinds.fill(null); out.push(null); continue; }
    for (let k = m.level + 1; k <= MAX_LEVEL; k++) { counters[k] = 0; kinds[k] = null; }
    if (kinds[m.level] !== m.list) { counters[m.level] = 0; kinds[m.level] = m.list; }
    counters[m.level] += 1;
    out.push({ list: m.list, level: m.level, label: marker(m.list, m.level, counters[m.level]) });
  }
  return out;
}
