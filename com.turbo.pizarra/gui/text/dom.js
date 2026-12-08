// The editor's DOM and the text object (pizarra-frontend.md, section 11).
// The model is drawn as one <div> per line (list lines carry data-list,
// data-level and data-label), with <b> for bold and <a> for links. Reading goes
// the other way and keeps only bold, links and list lines: everything else the
// browser or a paste brings in is dropped. Text is always set as text, never as
// HTML.
import { normalize, listLabels, lineStarts, lineAt, validHref, plain } from './model.js';
import { MAX_TEXT } from '../limits.js';

const BLOCKS = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'TR', 'TABLE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'HEAD', 'TITLE', 'META', 'NOSCRIPT', 'SVG']);

// ---- model -> DOM ----

export function renderText(div, text) {
  const t = normalize(text);
  const labels = listLabels(t);
  const starts = lineStarts(t.s);
  const bolds = t.marks.filter((m) => m.bold).map((m) => m.bold);
  const links = t.marks.filter((m) => m.link);
  const lines = starts.map((p0, i) => {
    const p1 = i + 1 < starts.length ? starts[i + 1] - 1 : t.s.length;
    const line = document.createElement('div');
    const lab = labels[i];
    if (lab) {
      line.dataset.list = lab.list;
      line.dataset.level = String(lab.level);
      line.dataset.label = lab.label;
      line.style.setProperty('--lvl', String(lab.level));
    }
    const cuts = new Set([p0, p1]);
    for (const [a, b] of bolds) { cuts.add(a); cuts.add(b); }
    for (const l of links) { cuts.add(l.link[0]); cuts.add(l.link[1]); }
    const edges = [...cuts].filter((c) => c >= p0 && c <= p1).sort((x, y) => x - y);
    for (let k = 0; k < edges.length - 1; k++) {
      const a = edges[k];
      const b = edges[k + 1];
      if (a >= b) continue;
      let node = document.createTextNode(t.s.slice(a, b));
      if (bolds.some(([x, y]) => x <= a && a < y)) { const el = document.createElement('b'); el.append(node); node = el; }
      const link = links.find((l) => l.link[0] <= a && a < l.link[1]);
      if (link) {
        const el = document.createElement('a');
        el.href = link.href;
        el.target = '_blank';
        el.rel = 'noopener noreferrer';
        el.append(node);
        node = el;
      }
      line.append(node);
    }
    if (p0 === p1) line.append(document.createElement('br'));
    return line;
  });
  div.replaceChildren(...lines);
}

// ---- DOM -> model ----

function isBoldEl(el) {
  const w = el.style && el.style.fontWeight;
  if (w) return w === 'bold' || w === 'bolder' || Number(w) >= 600;
  return el.tagName === 'B' || el.tagName === 'STRONG';
}

// Whether a <br> only holds an empty line open (nothing with text after it in
// its block), so it is not a new line of its own.
function isPlaceholder(br) {
  for (let n = br.nextSibling; n; n = n.nextSibling) {
    if (n.nodeType === 3 && n.data.length) return false;
    if (n.nodeType === 1 && (n.textContent.length || n.tagName === 'BR')) return false;
  }
  const p = br.parentNode;
  return !p || BLOCKS.has(p.tagName) || p.dataset?.root === '1' || p.nodeType === 11 || p.isContentEditable === true;
}

// Reads a tree into a text object. html: true is for pasted HTML: white space
// collapses, and <ul>/<ol>/<li> become list lines.
export function readNode(root, { html = false } = {}) {
  const lines = [{ segs: [], attrs: null }];
  let cur = lines[0];
  let anyBlock = false;
  let needBreak = false;
  const newLine = (attrs) => { cur = { segs: [], attrs }; lines.push(cur); needBreak = false; };
  const lists = []; // the open ul/ol, for pasted HTML

  function blockAttrs(el) {
    if (el.dataset && el.dataset.list && (el.dataset.list === 'bullet' || el.dataset.list === 'number')) {
      return { list: el.dataset.list, level: Math.max(1, Math.min(3, Number(el.dataset.level) || 1)) };
    }
    if (html && el.tagName === 'LI' && lists.length) {
      return { list: lists[lists.length - 1] === 'OL' ? 'number' : 'bullet', level: Math.min(3, lists.length) };
    }
    return null;
  }

  function text(str, fmt) {
    let s = str;
    if (html) s = s.replace(/[\s ]+/g, ' ');
    if (!s) return;
    if (needBreak) newLine(null);
    const parts = s.split('\n');
    parts.forEach((p, i) => {
      if (i > 0) newLine(null);
      if (p) cur.segs.push({ text: p, bold: fmt.bold, href: fmt.href });
    });
  }

  function walk(node, fmt) {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) { text(child.data, fmt); continue; }
      if (child.nodeType !== 1 || SKIP.has(child.tagName)) continue;
      const tag = child.tagName;
      if (tag === 'BR') {
        if (isPlaceholder(child)) { if (needBreak) newLine(null); continue; }
        if (needBreak) newLine(null);
        newLine(null);
        continue;
      }
      const next = { ...fmt };
      if (isBoldEl(child)) next.bold = true;
      else if (child.style && child.style.fontWeight) next.bold = false;
      if (tag === 'A' && validHref(child.getAttribute('href'))) next.href = child.getAttribute('href');
      if (tag === 'UL' || tag === 'OL') {
        lists.push(tag);
        walk(child, next);
        lists.pop();
        needBreak = true;
        continue;
      }
      if (BLOCKS.has(tag)) {
        const attrs = blockAttrs(child);
        if (!anyBlock && lines.length === 1 && !cur.segs.length) cur.attrs = attrs;
        else if (needBreak || cur.segs.length || anyBlock) newLine(attrs);
        anyBlock = true;
        needBreak = false;
        walk(child, next);
        needBreak = true;
        continue;
      }
      walk(child, next);
    }
  }
  walk(root, { bold: false, href: null });

  let s = '';
  const marks = [];
  lines.forEach((line, i) => {
    if (i > 0) s += '\n';
    if (html) {
      // Pasted HTML: trim each line, as a browser shows it.
      while (line.segs.length && !line.segs[0].text.trim()) line.segs.shift();
      if (line.segs.length) line.segs[0].text = line.segs[0].text.replace(/^ +/, '');
      if (line.segs.length) line.segs[line.segs.length - 1].text = line.segs[line.segs.length - 1].text.replace(/ +$/, '');
    }
    for (const seg of line.segs) {
      const a = s.length;
      s += seg.text;
      if (seg.bold) marks.push({ bold: [a, s.length] });
      if (seg.href) marks.push({ link: [a, s.length], href: seg.href });
    }
    if (line.attrs) marks.push({ line: i, ...line.attrs });
  });
  return normalize({ s: s.slice(0, MAX_TEXT), marks });
}

export const readText = (div) => readNode(div);

// ---- the caret, as character offsets ----

export function getCaret(div) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!div.contains(range.startContainer) || !div.contains(range.endContainer)) return null;
  const at = (node, offset) => {
    const r = document.createRange();
    r.setStart(div, 0);
    r.setEnd(node, offset);
    const box = document.createElement('div');
    box.dataset.root = '1';
    box.append(r.cloneContents());
    return readNode(box).s.length;
  };
  const start = at(range.startContainer, range.startOffset);
  const end = range.collapsed ? start : at(range.endContainer, range.endOffset);
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

// Where offset `off` is in a div drawn by renderText.
function point(div, s, off) {
  const line = lineAt(s, off);
  const col = off - lineStarts(s)[line];
  const el = div.children[line];
  if (!el) return [div, div.childNodes.length];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let acc = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (acc + n.data.length >= col) return [n, col - acc];
    acc += n.data.length;
  }
  return [el, 0];
}

export function setCaret(div, s, start, end = start) {
  const sel = window.getSelection();
  if (!sel) return;
  const r = document.createRange();
  r.setStart(...point(div, s, start));
  r.setEnd(...point(div, s, end));
  sel.removeAllRanges();
  sel.addRange(r);
}

// ---- paste ----

// What a paste brings in: the HTML cleaned to bold, links and list lines, or
// else the plain text.
export function pastedText(e) {
  const data = e.clipboardData;
  const html = data && data.getData('text/html');
  if (html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const t = readNode(doc.body, { html: true });
    if (t.s.trim()) return t;
  }
  return plain(((data && data.getData('text/plain')) || '').replace(/\r\n?/g, '\n'));
}
