// Step 12: every preset colour for stickies, shapes and sections is checked for
// contrast with its text in both themes (whiteboard-product.md, section 6.12), at
// WCAG AA (4.5:1), with the design system's own values from gui/design/pana.css.
// A failure is a design-system matter: Whiteboard does not change its colours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseHex, over, contrast, AA } from '../../gui/canvas/contrast.js';
import { TINTS, SWATCHES, STICKY_DARK_STRENGTH, stronger, isDark } from '../../gui/canvas/tokens.js';
import { FILL } from '../../gui/canvas/draw/section.js';

const css = readFileSync(fileURLToPath(new URL('../../gui/design/pana.css', import.meta.url)), 'utf8');

// A token's light and dark values: light-dark(a, b), or one value for both;
// plain colour tokens come from :root and :root[data-theme="dark"].
function token(name) {
  const m = new RegExp(`${name}:\\s*([^;]+);`).exec(css);
  assert.ok(m, name);
  const v = m[1].trim();
  const ld = /^light-dark\(\s*(#[0-9a-fA-F]+)\s*,\s*(#[0-9a-fA-F]+)\s*\)$/.exec(v);
  return ld ? { light: ld[1], dark: ld[2] } : { light: v, dark: v };
}
function themed(name) {
  const light = new RegExp(`:root\\s*\\{[^}]*?${name}:\\s*(#[0-9a-fA-F]+)`).exec(css);
  const dark = new RegExp(`:root\\[data-theme="dark"\\]\\s*\\{[^}]*?${name}:\\s*(#[0-9a-fA-F]+)`).exec(css);
  assert.ok(light && dark, name);
  return { light: light[1], dark: dark[1] };
}

const body = themed('--pana-color-background-body');
const surface = themed('--pana-color-background-surface');
const text = themed('--pana-color-text-primary');

// A tint as a sticky draws it: STICKY_DARK_STRENGTH times as strong in the dark theme.
function stickyFill(fill, theme) {
  if (theme !== 'dark' || fill[3] === 1) return fill;
  return [...fill.slice(0, 3), Math.min(1, fill[3] * STICKY_DARK_STRENGTH)];
}

// CIE76 colour difference of two opaque colours (sRGB, D65).
function deltaE(a, b) {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lab = ([r, g, bl]) => {
    const [R, G, B] = [r, g, bl].map(lin);
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const X = f((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
    const Y = f(R * 0.2126 + G * 0.7152 + B * 0.0722);
    const Z = f((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
  };
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

function ratios() {
  const out = [];
  for (const theme of ['light', 'dark']) {
    const b = parseHex(body[theme]);
    const s = parseHex(surface[theme]);
    for (const tint of TINTS) {
      const fill = parseHex(token(`--pana-tint-${tint}`)[theme]);
      const ink = parseHex(token(`--pana-tint-on-${tint}`)[theme]);
      // A sticky: the surface, then its tint over it (draw/sticky.js), stronger
      // in the dark theme.
      out.push({ theme, what: `sticky ${tint}`, ratio: contrast(ink, over(stickyFill(fill, theme), s)) });
      // Text on the board inside a section: the section's fill over the board
      // (draw/section.js, FILL).
      const f = FILL[theme];
      const base = f.from === 'on' ? ink : fill;
      const sectionFill = [...base.slice(0, 3), base[3] * f.alpha];
      out.push({ theme, what: `text in a ${tint} section`, ratio: contrast(parseHex(text[theme]), over(sectionFill, b)) });
      // A shape: its tint over the board (draw/shape.js).
      out.push({ theme, what: `shape ${tint}`, ratio: contrast(ink, over(fill, b)) });
    }
    // A shape with no fill, a text box, a section's name: the text on the board.
    out.push({ theme, what: 'text on the board', ratio: contrast(parseHex(text[theme]), b) });
  }
  return out;
}

test('the contrast maths matches WCAG', () => {
  assert.equal(contrast(parseHex('#000000'), parseHex('#FFFFFF')).toFixed(1), '21.0');
  assert.equal(contrast(parseHex('#777777'), parseHex('#FFFFFF')).toFixed(2), '4.48');
  assert.deepEqual(over(parseHex('#00000080'), parseHex('#FFFFFF')).map((c) => c.toFixed(2)), ['0.50', '0.50', '0.50', '1.00']);
});

test('every preset colour has AA contrast with its text in both themes', () => {
  const low = ratios().filter((r) => r.ratio < AA);
  assert.deepEqual(low.map((r) => `${r.theme} ${r.what}: ${r.ratio.toFixed(2)}`), []);
});

// Issue #43: in the dark theme cyan, teal and green (swatches 7, 8 and 9) were
// hard to tell apart (CIE76 delta E 7.6 between cyan and teal). As drawn now,
// neighbouring swatches differ by at least this much in the dark theme. The
// light theme draws the tokens as they are.
const MIN_DELTA_E = 10;

test('neighbouring sticky colours stay apart in the dark theme', () => {
  const s = parseHex(surface.dark);
  const drawn = (tint) => over(stickyFill(parseHex(token(`--pana-tint-${tint}`).dark), 'dark'), s);
  const close = [];
  for (let i = 1; i < SWATCHES.length; i++) {
    const d = deltaE(drawn(SWATCHES[i - 1]), drawn(SWATCHES[i]));
    if (d < MIN_DELTA_E) close.push(`${SWATCHES[i - 1]}/${SWATCHES[i]}: ${d.toFixed(1)}`);
  }
  assert.deepEqual(close, []);
});

test('a dark sticky tint is drawn stronger, an opaque one as it is', () => {
  assert.equal(stronger('rgba(13, 183, 175, 0.2)', 1.5), 'rgba(13, 183, 175, 0.3)');
  assert.equal(stronger('rgb(69, 64, 58)', 1.5), 'rgb(69, 64, 58)');
  assert.equal(stronger('rgba(1, 2, 3, 0.8)', 1.5), 'rgba(1, 2, 3, 1)');
  assert.equal(isDark('rgb(38, 36, 34)'), true);
  assert.equal(isDark('rgb(249, 248, 246)'), false);
});
