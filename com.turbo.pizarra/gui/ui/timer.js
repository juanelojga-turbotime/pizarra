// The server owns the shared deadline. Between board updates only the digits tick.
// Since #215 (15 Dec 2026) the start form is the shared time picker, the same
// one "Start a vote" uses, and the trigger is the same clock pill as a vote's.
import { h, newId } from './dom.js';
import { timePicker } from './timepicker.js';
import { toast, toastError } from './notices.js';
import { icon } from '../icons.js';
import { clockText, makeDeadline, phaseOf } from '../votetimer.js';

export function makeBoardTimer({ api, boardId, t, refresh }) {
  const id = newId('board-timer');
  const label = h('span', {}, t('timer.button'));
  const trigger = h('button', {
    type: 'button', className: 'pana-button pana-button--secondary pana-button--sm board-timer',
    'aria-label': t('timer.title'), 'aria-haspopup': 'dialog', 'aria-controls': id, popovertarget: id, disabled: true,
  }, icon('clock-01'), label);
  const picker = timePicker({ t, minutes: 3, presets: [1, 3, 5, 10], max: 60, label: t('timer.title') });
  const start = h('button', { type: 'submit', className: 'pana-button pana-button--primary pana-button--sm' },
    t('timer.start'));
  const cancel = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm',
    popovertarget: id, popovertargetaction: 'hide' }, t('common.cancel'));
  const form = h('form', { className: 'board-timer-form' }, picker.el,
    h('p', { className: 'panel-text board-timer-hint' }, t('timer.hint')),
    h('div', { className: 'board-timer-row board-timer-row--end' }, cancel, start));
  const pause = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm',
    onClick: () => send(timer.status === 'paused' ? 'resume' : 'pause') });
  const add = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm',
    onClick: () => send('add') }, t('timer.add'));
  const end = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-button--sm',
    onClick: () => send('end') }, t('timer.end'));
  const actions = h('div', { className: 'board-timer-row', hidden: true }, pause, add, end);
  const clock = h('div', { className: 'board-timer-time', role: 'timer', hidden: true });
  const close = h('button', { type: 'button', className: 'pana-button pana-button--ghost pana-button--sm',
    popovertarget: id, popovertargetaction: 'hide' }, t('common.close'));
  const panel = h('div', { id, className: 'pana-popover board-timer-panel', popover: 'auto', role: 'dialog',
    'aria-label': t('timer.title'), 'data-placement': 'below', 'data-alignment': 'end' },
  h('div', { className: 'board-timer-heading' }, t('timer.title'), close), clock, form, actions);
  document.body.append(panel);

  let timer = null;
  let interval = null;
  let busy = false;
  let destroyed = false;
  const deadline = makeDeadline({ now: () => performance.now() });
  const place = () => {
    if (panel.matches(':popover-open')) window.PanaPopover.place(panel, trigger);
  };
  window.addEventListener('resize', place);
  panel.addEventListener('toggle', (event) => {
    if (event.newState === 'open' && !destroyed) {
      place();
      (form.hidden ? pause : start).focus({ preventScroll: true });
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    send('start', picker.minutes());
  });

  function draw() {
    const paused = timer.status === 'paused';
    const left = deadline.left() ?? timer.seconds;
    const finished = timer.status === 'finished' || (timer.status === 'running' && left === 0);
    const active = paused || (timer.status === 'running' && !finished);
    let text = t('timer.button');
    if (finished) text = t('vote.timeUp');
    else if (paused) text = t('timer.paused', { time: clockText(left) });
    else if (active) text = clockText(left);
    if (label.textContent !== text) {
      label.textContent = text;
      clock.textContent = text;
      trigger.setAttribute('aria-label', active || finished ? `${t('timer.title')}, ${text}` : t('timer.title'));
    }
    trigger.classList.toggle('board-timer--active', active);
    trigger.classList.toggle('timer-pill', active || finished);
    const warn = finished || (!paused && active && phaseOf(left) === 'warn');
    trigger.classList.toggle('board-timer--warn', warn);
    trigger.classList.toggle('timer-pill--warn', warn);
    add.disabled = busy || left >= 3600;
    if (form.hidden !== active) {
      const focused = panel.contains(document.activeElement);
      form.hidden = active;
      actions.hidden = !active;
      if (focused) (active ? pause : start).focus();
    }
    clock.hidden = !active && !finished;
    if (interval !== null && !active) {
      clearInterval(interval);
      interval = null;
      if (finished) refresh();
    }
  }

  function receive(next) {
    if (destroyed || !next || (timer && next.revision < timer.revision)) return;
    // Expiry doesn't write a new revision. Ignore a late running snapshot at zero.
    if (timer?.revision === next.revision && next.status === 'running' &&
        (timer.status === 'finished' || deadline.left() === 0)) return;
    const changed = timer?.revision !== next.revision || timer.status !== next.status;
    timer = next;
    trigger.disabled = false;
    if (next.status === 'running') {
      deadline.update(next.revision, next.seconds);
      if (interval === null) interval = setInterval(draw, 250);
    } else {
      deadline.clear();
      clearInterval(interval);
      interval = null;
    }
    if (changed) pause.textContent = t(next.status === 'paused' ? 'timer.resume' : 'timer.pause');
    draw();
    if (changed) place();
  }

  async function send(action, duration = 0) {
    if (busy || destroyed) return;
    busy = true;
    panel.setAttribute('aria-busy', 'true');
    try {
      const reply = await api.updateTimer(boardId, action, timer.revision, duration);
      if (destroyed) return;
      receive(reply.timer);
      if (!reply.applied) toast(t('timer.changed'));
      else if (action === 'start' || action === 'end') panel.hidePopover();
    } catch (err) {
      if (!destroyed) { toastError(t, err); refresh(); }
    } finally {
      busy = false;
      panel.removeAttribute('aria-busy');
      if (!destroyed) draw();
    }
  }

  return {
    trigger, receive,
    destroy() {
      destroyed = true;
      clearInterval(interval);
      window.removeEventListener('resize', place);
      panel.remove();
    },
  };
}
