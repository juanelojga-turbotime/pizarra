// Banner and Toast (pizarra-frontend.md, sections 15 and 20). Every error code has
// its own string; the handler's English detail goes to the console only.
import { h } from './dom.js';

export function errorText(t, err, vars = {}) {
  const code = (err && err.code) || 'internal';
  const key = `error.${code}`;
  const text = t(key, vars);
  return text === key ? t('error.internal') : text;
}

export function toast(message, opts = {}) {
  return window.PanaToast?.show({ message, ...opts });
}

export function toastError(t, err, vars) {
  if (err && err.code === 'share_ended') return null; // Pana closes the trick itself
  return toast(errorText(t, err, vars));
}

// A lasting state: "View only", "Can't reach the host", ... with an optional title.
export function banner(text, kind = 'info', title = null) {
  return h('div', { className: 'pana-banner-frame', role: 'status' },
    h('div', { className: `pana-banner pana-banner--${kind}` },
      h('div', { className: 'pana-banner__content' },
        title ? h('div', { className: 'pana-banner__title' }, title) : null,
        h('div', { className: 'pana-banner__description' }, text))));
}
