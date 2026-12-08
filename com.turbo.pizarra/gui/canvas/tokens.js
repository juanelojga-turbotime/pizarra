// The --pana-* tokens the canvas needs, read into one plain object
// (pizarra-frontend.md, section 9, "Tokens"). Read on boot and again when the
// theme changes. Elements store token names, never colour values.
//
// Some tokens are written with light-dark() or var(), which a canvas cannot
// parse, so each colour is resolved through a hidden probe element and read back
// as the browser's computed rgb() value.
export const TINTS = ['blue', 'cyan', 'green', 'orange', 'pink', 'purple', 'red', 'teal', 'yellow'];
// The order of the colour swatches, as in the mockup (Board.dc.html).
export const SWATCHES = ['yellow', 'orange', 'pink', 'red', 'purple', 'blue', 'cyan', 'teal', 'green'];

export function readTokens(root = document.documentElement) {
  const css = getComputedStyle(root);
  const raw = (name) => css.getPropertyValue(name).trim();
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
  (document.body || root).append(probe);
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
    accent: color('--pana-color-accent'),
    focus: color('--pana-color-focus-ring'),
    success: color('--pana-color-success'),
    onSuccess: color('--pana-color-on-success'),
    font: raw('--pana-font-family') || 'Inter, system-ui, sans-serif',
    shadow: color('--pana-color-text-primary'),
    tints,
    onTints,
  };
  probe.remove();
  return out;
}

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
