// The access message in the board list (whiteboard-frontend.md, section 15;
// issue #81). A person in no Group cannot create boards: they read whom to ask,
// can ask in one click with an optional note, and get a ready message to send
// themselves (Whiteboard cannot message another person, so it is copied, never
// sent). The admin and every Group manager see the request in People.
// - No boards: an EmptyState with the note field, "Ask for access" and the
//   ready message with "Copy".
// - Boards already (an owner added them): an info Banner above the cards, with
//   "Ask for access" in its end slot; no note, no ready message.
// - After asking: "Request sent to {admin} and the Group managers." instead of
//   the field and the button, until the request is answered or dismissed.
// - On a phone (view only, section 16): the text and the ready message, no button.
import { h, newId } from './dom.js';
import { icon } from '../icons.js';
import { banner, toast, toastError } from './notices.js';
import { MAX_ACCESS_NOTE } from '../limits.js';

// Whether the board list shows the access message, and how. Null for the admin
// and for anyone in a Group (they see the normal list). No DOM: tests import it.
export function accessState(data, { phone = false } = {}) {
  if (!data || data.is_admin || (data.groups || []).length) return null;
  const sent = !!data.access_requested;
  return { mode: (data.boards || []).length ? 'banner' : 'empty', sent, canAsk: !phone && !sent, phone: !!phone };
}

// The texts, by the admin's name, or "your admin" when there is none yet.
export function accessTexts(t, data) {
  const admin = data?.admin_name || '';
  const pick = (key) => (admin ? t(key, { admin }) : t(`${key}NoName`));
  return { title: t('access.title'), body: pick('access.body'), sent: pick('access.sent'), copy: pick('access.copyText') };
}

// The counter shows only near the limit, as the design system's fields do.
export function noteCount(t, value) {
  const n = [...value].length;
  return n >= MAX_ACCESS_NOTE - 40 ? t('access.noteCount', { n, max: MAX_ACCESS_NOTE }) : '';
}

// Copies the ready message. Without the clipboard (a frame may refuse it), the
// read-only field is selected so the person can copy it with the keyboard.
async function copy(t, text, field) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t('access.copied'));
  } catch {
    field.focus();
    field.select();
    toast(t('access.copyFailed'));
  }
}

function readyMessage(t, text) {
  const id = newId('ready');
  const field = h('textarea', { className: 'pana-text-area__control', id, rows: '3', readonly: true }, text);
  field.value = text;
  const button = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm access-copy' },
    icon('clipboard', 'pana-icon pana-icon--sm'), t('access.copy'));
  button.addEventListener('click', () => copy(t, text, field));
  return h('div', { className: 'pana-field access-ready' },
    h('div', { className: 'pana-field__labels' }, h('label', { className: 'pana-field__label', for: id }, t('access.readyLabel'))),
    h('div', { className: 'pana-text-area pana-text-area--resize-none' }, field),
    h('div', { className: 'access-ready__actions' }, button));
}

// onAsk(note) sends request_access; the caller reloads the list after it.
function askButton(t, onAsk, readNote, small = false) {
  const button = h('button', { type: 'button', className: `pana-button pana-button--primary access-ask${small ? ' pana-button--sm' : ''}` },
    t('access.ask'));
  button.addEventListener('click', async () => {
    if (button.getAttribute('aria-busy')) return;
    button.setAttribute('aria-busy', 'true');
    try {
      await onAsk(readNote());
    } catch (err) {
      toastError(t, err);
    } finally {
      button.removeAttribute('aria-busy');
    }
  });
  return button;
}

function noteField(t) {
  const id = newId('note');
  const statusId = newId('count');
  const input = h('input', { className: 'pana-text-input__input', id, type: 'text', autocomplete: 'off',
    maxlength: String(MAX_ACCESS_NOTE), placeholder: t('access.notePlaceholder'), 'aria-describedby': statusId });
  const count = h('p', { className: 'pana-field__description access-count', id: statusId, 'aria-live': 'polite' });
  input.addEventListener('input', () => { count.textContent = noteCount(t, input.value); });
  const field = h('div', { className: 'pana-field access-note' },
    h('div', { className: 'pana-field__labels' },
      h('label', { className: 'pana-field__label pana-field__label--hidden', for: id }, t('access.notePlaceholder'))),
    h('div', { className: 'pana-text-input' }, input), count);
  return { field, input };
}

// The EmptyState for a person in no Group with no boards.
export function accessEmpty({ t, data, phone = false, onAsk }) {
  const state = accessState(data, { phone });
  const text = accessTexts(t, data);
  let action = null;
  if (state.sent) {
    action = h('p', { className: 'pana-empty-state__description access-sent', role: 'status' },
      icon('checkmark-circle-02', 'pana-icon pana-icon--sm'), text.sent);
  } else if (state.canAsk && onAsk) {
    const { field, input } = noteField(t);
    action = h('form', { className: 'access-form', novalidate: true, onSubmit: (e) => e.preventDefault() },
      field, askButton(t, onAsk, () => input.value.trim()));
  } else if (phone) {
    action = h('p', { className: 'pana-empty-state__description' }, t('access.phone'));
  }
  return h('div', { className: 'pana-empty-state access' },
    h('div', { className: 'pana-empty-state__icon', 'aria-hidden': 'true' }, icon('square-lock-02', 'pana-icon pana-icon--lg pana-icon--secondary')),
    h('div', { className: 'pana-empty-state__text' },
      h('h2', { className: 'pana-empty-state__title' }, text.title),
      h('p', { className: 'pana-empty-state__description' }, text.body)),
    action ? h('div', { className: 'pana-empty-state__actions access-actions' }, action) : null,
    readyMessage(t, text.copy));
}

// The info Banner above the cards for a person in no Group who has boards.
export function accessBanner({ t, data, phone = false, onAsk }) {
  const state = accessState(data, { phone });
  const text = accessTexts(t, data);
  const line = state.sent ? text.sent : phone ? `${text.body} ${t('access.phone')}` : text.body;
  // Not "no access to any boards": this person has some.
  const note = banner(line, 'info', state.sent ? null : t('access.bannerTitle'));
  if (state.canAsk && onAsk) {
    note.querySelector('.pana-banner').append(h('div', { className: 'pana-banner__end' }, askButton(t, onAsk, () => '', true)));
  }
  return note;
}

// What app.js passes as onAsk: request_access, a Toast, then the list reloads.
export async function askForAccess({ t, api, note }) {
  const reply = await api.requestAccess(note);
  // requested false: already in a Group (the reloaded list shows New board).
  if (reply.requested) toast(t('access.requestSent'));
  return reply;
}
