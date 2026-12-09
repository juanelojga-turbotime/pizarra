// Banner and Toast (pizarra-frontend.md, sections 15 and 20). Every error code has
// its own string; the handler's English detail goes to the console only.
import { h } from './dom.js';

export function errorText(t, err, vars = {}) {
  const code = (err && err.code) || 'internal';
  const key = `error.${code}`;
  const text = t(key, vars);
  return text === key ? t('error.internal') : text;
}

// What a screen that could not load says, and whether "Try again" can help.
// A 401 (no Pana session) has its own text and no retry.
export function loadFailure(err, offlineKey) {
  const code = err && err.code;
  if (code === 'no_session') return { key: 'error.no_session', retry: false };
  return { key: code === 'offline' ? offlineKey : 'error.internal', retry: true };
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
