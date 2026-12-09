// The --pana-* tokens the canvas needs, read into one plain object
// (whiteboard-frontend.md, section 9, "Tokens"). Read on boot and again when the
// theme changes. Elements store token names, never colour values.
//
// Some tokens are written with light-dark() or var(), which a canvas cannot
// parse, so each colour is resolved through a hidden probe element and read back
// as the browser's computed rgb() value.
export const TINTS = ['blue', 'cyan', 'green', 'orange', 'pink', 'purple', 'red', 'teal', 'yellow'];
// The order of the colour swatches, as in the mockup (Board.dc.html).
export const SWATCHES = ['yellow', 'orange', 'pink', 'red', 'purple', 'blue', 'cyan', 'teal', 'green'];

// root: the element the tokens are resolved against; the page's own by
// default, or a light root (lightRoot below) for the light theme's tokens.
export function readTokens(root = document.documentElement) {
  const css = getComputedStyle(root);
  const raw = (name) => css.getPropertyValue(name).trim();
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
  (root === document.documentElement ? (document.body || root) : root).append(probe);
  const color = (name) => {
    probe.style.color = '';
    probe.style.color = `var(${name})`;
    return getComputedStyle(probe).color;
  };
  const tints = {};
  const onTints = {};
  for (const tint of TINTS) {
    tints[tint] = color(`--pana-tint-${tint}`);
    onTints[tint] = color(`--pana-tint-on-${tint}`);
  }
  const out = {
    body: color('--pana-color-background-body'),
    surface: color('--pana-color-background-surface'),
    text: color('--pana-color-text-primary'),
    textSecondary: color('--pana-color-text-secondary'),
    border: color('--pana-color-border'),
    borderStrong: color('--pana-color-border-strong'),
    secondary: color('--pana-color-background-secondary'), // a table's header row (issue #45)
    accent: color('--pana-color-accent'),
    focus: color('--pana-color-focus-ring'),
    success: color('--pana-color-success'),
    onSuccess: color('--pana-color-on-success'),
    font: raw('--pana-font-family') || 'Inter, system-ui, sans-serif',
    shadow: color('--pana-color-text-primary'),
    tints,
    onTints,
  };
  out.dark = isDark(out.body);
  probe.remove();
  return out;
}

// The light theme's tokens, whatever theme the page shows (the board card
// thumbnail, issue #116). Resolved against a light root: lightRoot() below.
// `light` on the result is false when no plain `:root` rule could be read: the
// tokens are then the page's own theme (maybe dark), and a warning is logged
// once.
export function readLightTokens() {
  const vars = lightRootVars(document.styleSheets);
  const root = lightRoot(document, vars);
  try {
    return { ...readTokens(root), light: lightVarsFound(vars) };
  } finally {
    root.remove();
  }
}

// Whether lightRootVars found the light theme's values. When it did not, warns
// once per page, since the thumbnail then quietly takes the page's own theme.
let warnedNoLight = false;
export function lightVarsFound(vars, warn = console.warn) {
  if (vars.length) return true;
  if (!warnedNoLight) {
    warnedNoLight = true;
    warn('Whiteboard: the light theme tokens were not found; the thumbnail uses the page theme.');
  }
  return false;
}

// A hidden element that resolves --pana-* tokens as the light theme does,
// without touching the page's data-theme (which would redraw the board). The
// dark theme overrides some tokens on :root, so the plain `:root` rules' values
// (the light ones) are set on the element itself; data-pana-ds-media="light"
// makes the design system resolve light-dark() as light inside it.
export function lightRoot(doc, vars = lightRootVars(doc.styleSheets)) {
  const el = doc.createElement('div');
  el.setAttribute('data-pana-ds-media', 'light');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;color-scheme:light';
  for (const [name, value] of vars) el.style.setProperty(name, value);
  (doc.body || doc.documentElement).append(el);
  return el;
}

// The custom properties of every plain `:root` rule, in order (a later rule
// wins), looking inside @layer blocks but not inside @media (the system's dark
// scheme) or rules with [data-theme]. [[name, value]]. No DOM: the tests give
// plain objects shaped like CSSOM rules.
export function lightRootVars(sheets) {
  const vars = new Map();
  const walk = (rules) => {
    for (const rule of rules || []) {
      if (rule.media) continue; // @media
      if (rule.selectorText === undefined) {
        if (rule.cssRules) walk(rule.cssRules); // @layer, @supports
        continue;
      }
      if (rule.selectorText.trim() !== ':root') continue;
      const st = rule.style;
      for (let i = 0; i < st.length; i++) {
        const name = st[i];
        if (name.startsWith('--')) vars.set(name, st.getPropertyValue(name).trim());
      }
    }
  };
  for (const sheet of sheets || []) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; } // another origin's sheet
    walk(rules);
  }
  return [...vars];
}

// Whether a computed rgb() colour is a dark background: the dark theme's
// board. Some colours are drawn stronger there (issue #43).
export function isDark(rgb) {
  const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(String(rgb));
  if (!m) return false;
  const [r, g, b] = m.slice(1, 4).map(Number);
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

// The canvas keeps a colour's hue and makes it `k` times as strong: a
// translucent rgba() tint gets k times its alpha (at most 1). An opaque colour
// is returned as it is.
export function stronger(rgba, k) {
  const m = /^rgba\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*[,/]\s*([\d.]+)\s*\)$/.exec(String(rgba).trim());
  if (!m || k === 1) return rgba;
  const a = Math.min(1, Number(m[4]) * k);
  return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${Math.round(a * 1000) / 1000})`;
}

// In the dark theme a sticky's tint is drawn this much stronger than the
// token, so cyan, teal and green (and the other close pairs) stay apart; its
// text keeps AA contrast (tests/gui/contrast.test.js).
export const STICKY_DARK_STRENGTH = 1.5;

// Calls `onChange` when the theme changes: the data-theme attribute that
// index.html sets from ?theme= and pana:theme, or the system scheme.
export function watchTheme(onChange, root = document.documentElement) {
  const observer = new MutationObserver(() => onChange());
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', onChange);
  return () => {
    observer.disconnect();
    media.removeEventListener('change', onChange);
  };
}
