// Step 12: every preset colour for stickies, shapes and sections is checked for
// contrast with its text in both themes (pizarra-product.md, section 6.12), at
// WCAG AA (4.5:1), with the design system's own values from gui/design/pana.css.
// A failure is a design-system matter: Pizarra does not change its colours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseHex, over, contrast, AA } from '../../gui/canvas/contrast.js';
import { TINTS } from '../../gui/canvas/tokens.js';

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

function ratios() {
  const out = [];
  for (const theme of ['light', 'dark']) {
    const b = parseHex(body[theme]);
    const s = parseHex(surface[theme]);
    for (const tint of TINTS) {
      const fill = parseHex(token(`--pana-tint-${tint}`)[theme]);
      const ink = parseHex(token(`--pana-tint-on-${tint}`)[theme]);
      // A sticky: the surface, then its tint over it (draw/sticky.js).
      out.push({ theme, what: `sticky ${tint}`, ratio: contrast(ink, over(fill, s)) });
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
