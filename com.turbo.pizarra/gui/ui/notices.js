// Banner and Toast (whiteboard-frontend.md, sections 15 and 20). Every error code has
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

// While a Dialog or BottomSheet is open, the Toast would sit under its
// backdrop, dimmed and out of reach (the design system's Toast region lives
// outside the Dialog's top layer, issue #184): the notice shows as a Banner at
// the top of that Dialog instead, as when the Toast is missing.
export function toast(message, opts = {}) {
  if (window.PanaToast?.show && !openDialog()) return window.PanaToast.show({ message, ...opts });
  return noticeBanner(message, opts);
}

export function toastError(t, err, vars) {
  if (err && err.code === 'share_ended') return null; // Pana closes the trick itself
  const shown = toast(errorText(t, err, vars), { kind: 'error' });
  // An old tab called a call removed in 0.16.0 (set_owner, request_access and
  // the like): the page reloads with the new GUI.
  if (err && err.code === 'unknown_call' && typeof location !== 'undefined') setTimeout(() => location.reload(), 1500);
  return shown;
}

// The fallback when the design system's Toast is missing (issue #64), and the
// notice in an open Dialog (issue #184): one
// Banner at a time, never a silent no-op. Inside the topmost open Dialog or
// BottomSheet when there is one (a modal one makes the rest of the page
// inert), else in a fixed region at the bottom of the screen. An error stays
// in a Dialog until it is dismissed or the next notice replaces it, and goes
// after ERROR_MS in the fixed region, so it never covers the board for good;
// anything else goes after `duration`, as a Toast would. Returns {dismiss},
// like PanaToast.show.
const ERROR_MS = 10000;
let current = null;

function closeLabel() {
  return makeT(document.documentElement.lang)('common.close');
}

// A Dialog that is closing keeps `open` through its leave animation: it is no
// host any more (panel.js and confirm.js call releaseNotices when they close).
function openDialog() {
  const open = [...document.querySelectorAll('dialog[open]:not([data-closing])')];
  return open[open.length - 1] || null;
}

function noticeHost() {
  const top = openDialog();
  if (top) {
    return top.querySelector('.pana-dialog__content, .pana-bottom-sheet__body') || top;
  }
  let region = document.querySelector('.whiteboard-notice-region');
  if (!region) {
    region = h('div', { className: 'whiteboard-notice-region', 'aria-live': 'polite' });
    document.body.append(region);
  }
  return region;
}

// Called when a Dialog or BottomSheet starts to close: the open notice, if it
// sits in that Dialog, moves to the next host, so it outlives the Dialog.
export function releaseNotices(dialog) {
  dialog.setAttribute('data-closing', '');
  if (current && dialog.contains(current.el)) current.place();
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
  // The text goes in just after the Banner, so its live role already exists
  // when the text appears and screen readers announce it.
  const description = h('div', { className: 'pana-banner__description' });
  const el = h('div', { className: 'pana-banner-frame pana-banner-frame--med whiteboard-notice',
    role: kind === 'error' ? 'alert' : 'status' },
  h('div', { className: `pana-banner pana-banner--${kind} pana-banner--center` },
    h('div', { className: 'pana-banner__content' }, description),
    h('div', { className: 'pana-banner__end' }, end)));
  const place = () => {
    const host = noticeHost();
    host.prepend(el);
    // At the top of a Dialog that may be scrolled down: bring it into view.
    if (!host.classList.contains('whiteboard-notice-region')) el.scrollIntoView?.({ block: 'nearest' });
    const ms = kind !== 'error' ? duration
      : host.classList.contains('whiteboard-notice-region') ? ERROR_MS : 0;
    if (!timer && ms > 0) timer = setTimeout(dismiss, ms);
  };
  const handle = { dismiss, el, place };
  current = handle;
  place();
  setTimeout(() => description.append(message), 50);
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
