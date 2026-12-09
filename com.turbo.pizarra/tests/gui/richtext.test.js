// Bold, lists and links in the text object, and their layout (step 4;
// whiteboard-frontend.md, section 11).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalize, replaceRange, toggleBold, isBold, setLink, removeLink, linkAt, toggleList, indent,
  splitLine, insertText, listLabels, marker, toHref, validHref, linesIn, cutText, plain,
} from '../../gui/text/model.js';
import { MAX_TEXT } from '../../gui/limits.js';
import { layoutText, fontsFor, breakOffsets } from '../../gui/text/layout.js';

const T = (s, marks = []) => ({ s, marks });
const mono = (font) => (str) => str.length * (font.startsWith('700') ? 12 : 10);

test('normalize merges bold, cuts overlapping links and keeps one list mark a line', () => {
  const t = normalize(T('abcdef\nxy', [
    { bold: [3, 5] }, { bold: [0, 3] }, { bold: [4, 4] },
    { link: [0, 4], href: 'https://a.example' }, { link: [2, 6], href: 'https://b.example' },
    { link: [0, 1], href: 'javascript:x' },
    { line: 1, list: 'bullet', level: 1 }, { line: 1, list: 'number', level: 9 }, { line: 5, list: 'bullet', level: 1 },
  ]));
  assert.deepEqual(t.marks, [
    { bold: [0, 5] },
    { link: [0, 2], href: 'https://a.example' }, { link: [2, 6], href: 'https://b.example' },
    { line: 1, list: 'number', level: 3 },
  ]);
});

test('an edit moves bold, links and list lines', () => {
  const t = T('hello world\nnext', [{ bold: [6, 11] }, { link: [0, 5], href: 'https://h.example' },
    { line: 1, list: 'bullet', level: 2 }]);
  const a = replaceRange(t, 0, 0, 'Oh ');
  assert.equal(a.s, 'Oh hello world\nnext');
  assert.deepEqual(a.marks, [{ bold: [9, 14] }, { link: [3, 8], href: 'https://h.example' }, { line: 1, list: 'bullet', level: 2 }]);
  // Typing at the end of the bold range does not make it bold.
  assert.deepEqual(replaceRange(t, 11, 11, '!').marks[0], { bold: [6, 11] });
  // A new line before the list line moves its mark down.
  assert.deepEqual(replaceRange(t, 5, 5, '\n').marks.at(-1), { line: 2, list: 'bullet', level: 2 });
  // Joining the lines drops the second line's mark.
  const joined = replaceRange(t, 11, 12, '');
  assert.equal(joined.s, 'hello worldnext');
  assert.equal(joined.marks.some((m) => 'line' in m), false);
  // Deleting into a bold range shortens it.
  assert.deepEqual(replaceRange(t, 8, 20, '').marks.filter((m) => m.bold), [{ bold: [6, 8] }]);
});

test('bold toggles on and off', () => {
  const t = T('one two three');
  const on = toggleBold(t, 4, 7);
  assert.deepEqual(on.marks, [{ bold: [4, 7] }]);
  assert.equal(isBold(on, 4, 7), true);
  const wider = toggleBold(on, 0, 13);
  assert.deepEqual(wider.marks, [{ bold: [0, 13] }]);
  assert.deepEqual(toggleBold(wider, 4, 7).marks, [{ bold: [0, 4] }, { bold: [7, 13] }]);
  assert.deepEqual(toggleBold(t, 3, 3).marks, []);
});

test('links: only http, https and mailto; set, find and remove', () => {
  assert.equal(validHref('https://pana.example'), true);
  assert.equal(validHref('javascript:alert(1)'), false);
  assert.equal(toHref('pana.example/x'), 'https://pana.example/x');
  assert.equal(toHref('ana@example.com'), 'mailto:ana@example.com');
  assert.equal(toHref('ftp://x'), null);
  assert.equal(toHref('  '), null);
  const t = setLink(T('see the docs'), 8, 12, 'https://docs.example');
  assert.equal(linkAt(t, 9).href, 'https://docs.example');
  assert.equal(linkAt(t, 7), null);
  assert.deepEqual(setLink(T('x'), 0, 1, 'javascript:x').marks, []);
  assert.deepEqual(removeLink(t, 10, 12).marks, [{ link: [8, 10], href: 'https://docs.example' }]);
  // A pasted address with spaces around it is kept without them: the server refuses them.
  assert.deepEqual(normalize(T('Pana', [{ link: [0, 4], href: '\n https://pana.example ' }])).marks,
    [{ link: [0, 4], href: 'https://pana.example' }]);
});

test('the length limit never cuts an emoji in half', () => {
  const s = `${'a'.repeat(MAX_TEXT - 1)}\u{1F600}`; // the emoji's two halves straddle the limit
  assert.equal(cutText(s), 'a'.repeat(MAX_TEXT - 1));
  assert.equal(plain(s).s.length, MAX_TEXT - 1);
  const r = replaceRange(T('a'.repeat(MAX_TEXT - 1)), MAX_TEXT - 1, MAX_TEXT - 1, '\u{1F600}');
  assert.equal(r.s, 'a'.repeat(MAX_TEXT - 1));
  assert.equal(cutText('ok\u{1F600}'), 'ok\u{1F600}');
});

test('list buttons, indent and outdent', () => {
  const t = T('a\nb\nc');
  const bul = toggleList(t, [0, 1], 'bullet');
  assert.deepEqual(bul.marks, [{ line: 0, list: 'bullet', level: 1 }, { line: 1, list: 'bullet', level: 1 }]);
  assert.deepEqual(toggleList(bul, [0, 1], 'bullet').marks, []);
  const num = toggleList(indent(bul, [1], 1), [0, 1, 2], 'number');
  assert.deepEqual(num.marks.map((m) => [m.line, m.list, m.level]), [[0, 'number', 1], [1, 'number', 2], [2, 'number', 1]]);
  assert.deepEqual(indent(indent(num, [1], 1), [1], 1).marks[1].level, 3);
  assert.equal(indent(num, [2], -1).marks.some((m) => m.line === 2), false);
  assert.deepEqual(indent(t, [0], 1).marks, []); // plain lines do not move
  assert.deepEqual(linesIn(t, 0, 3), [0, 1]);
});

test('Enter goes on with a list, and ends it on an empty item', () => {
  const t = T('one', [{ line: 0, list: 'number', level: 2 }]);
  const a = splitLine(t, 3, 3);
  assert.equal(a.text.s, 'one\n');
  assert.equal(a.caret, 4);
  assert.deepEqual(a.text.marks.at(-1), { line: 1, list: 'number', level: 2 });
  const b = splitLine(a.text, 4, 4);
  assert.equal(b.text.s, 'one\n');
  assert.deepEqual(b.text.marks, [{ line: 0, list: 'number', level: 2 }]);
  const plain = splitLine(T('ab'), 1, 1);
  assert.deepEqual([plain.text.s, plain.text.marks, plain.caret], ['a\nb', [], 2]);
});

test('pasting a text object keeps its marks in place', () => {
  const frag = T('B\nitem', [{ bold: [0, 1] }, { line: 1, list: 'bullet', level: 1 }]);
  const r = insertText(T('A C'), 2, 2, frag);
  assert.equal(r.text.s, 'A B\nitemC');
  assert.deepEqual(r.text.marks, [{ bold: [2, 3] }, { line: 1, list: 'bullet', level: 1 }]);
  assert.equal(r.caret, 8);
});

test('numbered lists count 1, a, i, restart after a plain line, and mix with bullets', () => {
  const lines = ['x', 'x', 'x', 'x', 'x', 'x', 'x', 'x', 'x'].join('\n');
  const t = T(lines, [
    { line: 0, list: 'number', level: 1 },
    { line: 1, list: 'number', level: 2 },
    { line: 2, list: 'number', level: 3 },
    { line: 3, list: 'number', level: 3 },
    { line: 4, list: 'bullet', level: 2 },
    { line: 5, list: 'number', level: 1 },
    { line: 6, list: 'number', level: 2 },
    // line 7 is plain
    { line: 8, list: 'number', level: 1 },
  ]);
  assert.deepEqual(listLabels(t).map((l) => l && l.label), ['1.', 'a.', 'i.', 'ii.', '◦', '2.', 'a.', null, '1.']);
  assert.equal(marker('number', 2, 27), 'aa.');
  assert.equal(marker('number', 3, 14), 'xiv.');
});

test('layout measures bold runs in bold and indents list lines', () => {
  const fonts = fontsFor(16, 'Inter');
  const t = T('ab cd', [{ bold: [0, 2] }]);
  const r = layoutText(t, 1000, fonts, mono);
  assert.equal(r.lines.length, 1);
  assert.deepEqual(r.lines[0].runs.map((x) => [x.text, x.bold, x.x]), [['ab', true, 0], [' cd', false, 24]]);
  assert.equal(r.width, 54);
  const list = layoutText(T('one two', [{ line: 0, list: 'number', level: 2 }]), 48 + 30, fonts, mono);
  // 24 per level at size 16: level 2 starts at 48, so only "one" fits.
  assert.deepEqual(list.lines.map((l) => [l.x, l.runs.map((x) => x.text).join(''), l.label || null]), [[48, 'one', 'a.'], [48, 'two', null]]);
  assert.equal(list.lines[0].labelX, 24);
  const big = layoutText(T('x', [{ line: 0, list: 'bullet', level: 1 }]), Infinity, fontsFor(32, 'Inter'), mono);
  assert.equal(big.lines[0].x, 48);
});

test('layout keeps links on their runs and wraps by offsets', () => {
  const t = T('go to docs now', [{ link: [6, 10], href: 'https://d.example' }]);
  const r = layoutText(t, 80, fontsFor(16, 'Inter'), mono);
  assert.deepEqual(r.lines.map((l) => l.runs.map((x) => [x.text, x.href])), [
    [['go to', null]], [['docs', 'https://d.example'], [' now', null]],
  ]);
  assert.deepEqual(r.lines.map((l) => [l.start, l.end]), [[0, 5], [6, 14]]);
  assert.deepEqual(breakOffsets('', 10, () => 0), [[0, 0]]);
});
