// Banner and Toast (pizarra-frontend.md, sections 15 and 20). Every error code has
// its own string; the handler's English detail goes to the console only.
import { h } from './dom.js';
import { icon } from '../icons.js';
import { makeT } from '../i18n.js';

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
  if (window.PanaToast?.show) return window.PanaToast.show({ message, ...opts });
  return noticeBanner(message, opts);
}

export function toastError(t, err, vars) {
  if (err && err.code === 'share_ended') return null; // Pana closes the trick itself
  return toast(errorText(t, err, vars), { kind: 'error' });
}

// The fallback when the design system's Toast is missing (issue #64): one
// Banner at a time, never a silent no-op. Inside the topmost open Dialog or
// BottomSheet when there is one (a modal one makes the rest of the page
// inert), else in a fixed region at the bottom of the screen. An error stays
// until it is dismissed or the next notice replaces it; anything else goes
// after `duration`, as a Toast would. Returns {dismiss}, like PanaToast.show.
let current = null;

function closeLabel() {
  return makeT(document.documentElement.lang)('common.close');
}

function noticeHost() {
  const open = [...document.querySelectorAll('dialog[open]')];
  const top = open[open.length - 1];
  if (top) {
    return top.querySelector('.pana-dialog__content, .pana-bottom-sheet__body') || top;
  }
  let region = document.querySelector('.pizarra-notice-region');
  if (!region) {
    region = h('div', { className: 'pizarra-notice-region', 'aria-live': 'polite' });
    document.body.append(region);
  }
  return region;
}

function noticeBanner(message, { kind = 'info', action, onAction, duration = 5000 } = {}) {
  current?.dismiss();
  let timer = null;
  const dismiss = () => {
    clearTimeout(timer);
    el.remove();
    if (current === handle) current = null;
  };
  const end = [];
  if (action) {
    end.push(h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm',
      onClick: () => { dismiss(); onAction?.(); } }, action));
  }
  end.push(h('button', { type: 'button', className: 'pana-banner__dismiss', 'aria-label': closeLabel(),
    onClick: dismiss }, icon('cancel-01', 'pana-icon')));
  const el = h('div', { className: 'pana-banner-frame pana-banner-frame--med pizarra-notice',
    role: kind === 'error' ? 'alert' : 'status' },
  h('div', { className: `pana-banner pana-banner--${kind} pana-banner--center` },
    h('div', { className: 'pana-banner__content' },
      h('div', { className: 'pana-banner__description' }, message)),
    h('div', { className: 'pana-banner__end' }, end)));
  noticeHost().prepend(el);
  const handle = { dismiss, el };
  current = handle;
  if (kind !== 'error' && duration > 0) timer = setTimeout(dismiss, duration);
  return handle;
}

// A lasting state: "View only", "Can't reach the host", ... with an optional title.
export function banner(text, kind = 'info', title = null) {
  return h('div', { className: 'pana-banner-frame', role: 'status' },
    h('div', { className: `pana-banner pana-banner--${kind}` },
      h('div', { className: 'pana-banner__content' },
        title ? h('div', { className: 'pana-banner__title' }, title) : null,
        h('div', { className: 'pana-banner__description' }, text))));
}
