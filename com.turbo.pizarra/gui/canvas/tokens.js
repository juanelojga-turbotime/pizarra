// The --pana-* tokens the canvas needs, read into one plain object
// (pizarra-frontend.md, section 9, "Tokens"). Read on boot and again when the
// theme changes. Elements store token names, never colour values.
export const TINTS = ['blue', 'cyan', 'green', 'orange', 'pink', 'purple', 'red', 'teal', 'yellow'];

export function readTokens(root = document.documentElement) {
  const css = getComputedStyle(root);
  const v = (name) => css.getPropertyValue(name).trim();
  const tints = {};
  const onTints = {};
  for (const tint of TINTS) {
    tints[tint] = v(`--pana-tint-${tint}`);
    onTints[tint] = v(`--pana-tint-on-${tint}`);
  }
  return {
    body: v('--pana-color-background-body'),
    surface: v('--pana-color-background-surface'),
    text: v('--pana-color-text-primary'),
    textSecondary: v('--pana-color-text-secondary'),
    border: v('--pana-color-border'),
    borderStrong: v('--pana-color-border-strong'),
    accent: v('--pana-color-accent'),
    focus: v('--pana-color-focus-ring'),
    tints,
    onTints,
  };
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
