// One time picker for the board timer and a vote's time limit (#215;
// whiteboard-frontend.md, section 10, "One timer, two uses"; mockup R1215Timer).
// A big clock ("3:00", or "No limit") between − and + IconButtons, one minute
// a step, and a row of ToggleButtons for the presets; the one matching the
// clock is pressed. Also the votes stepper of "Start a vote" (#212): − n +.
// stepMinutes and stepCount have no DOM, so tests drive them under node.
import { h, newId } from './dom.js';
import { icon } from '../icons.js';
import { clockText } from '../votetimer.js';

// The next value of the clock after − (delta -1) or + (delta 1). 0 means "No
// limit" and exists only when noLimit is true: − below 1 gives it, + from it
// gives 1. Never above max.
export function stepMinutes(minutes, delta, { max = 60, noLimit = false } = {}) {
  const low = noLimit ? 0 : 1;
  if (minutes === 0 && delta > 0) return 1;
  return Math.min(max, Math.max(low, minutes + delta));
}

// A stepper's next value, clamped to [min, max]; a value typed out of range or
// not a whole number falls back to the nearest valid one.
export function stepCount(value, delta, { min = 1, max = 20 } = {}) {
  const n = Number.isFinite(value) ? Math.round(value) : min;
  return Math.min(max, Math.max(min, n + delta));
}

const iconButton = (name, label, onClick) => h('button', {
  type: 'button', className: 'pana-button pana-button--secondary pana-icon-button time-picker__step',
  'aria-label': label, title: label, onClick,
}, icon(name, 'pana-icon pana-icon--sm'));

// timePicker({ t, minutes, presets, noLimit, max, label }) -> { el, minutes(), set(m) }
// `presets`: minutes for the ToggleButtons, 0 for "No limit". `label` names the
// group for screen readers.
export function timePicker({ t, minutes = 3, presets = [1, 3, 5, 10], noLimit = false, max = 60, label }) {
  let value = minutes;
  // Local (Camila, 15 Dec 2026): the clock reads as a timer, a stopwatch face
  // with mono digits, not a bare number.
  const clock = h('output', { className: 'time-picker__clock', 'aria-live': 'polite' });
  const face = h('div', { className: 'time-picker__face' }, icon('clock-01', 'pana-icon time-picker__glyph'), clock);
  const less = iconButton('minus-sign', t('timer.less'), () => set(stepMinutes(value, -1, { max, noLimit })));
  const more = iconButton('add-01', t('timer.more'), () => set(stepMinutes(value, 1, { max, noLimit })));
  const chips = presets.map((m) => {
    const b = h('button', { type: 'button', className: 'pana-button pana-button--sm pana-toggle-button time-picker__preset',
      'aria-pressed': 'false', 'data-minutes': String(m), onClick: () => set(m) },
    m === 0 ? t('vote.noLimit') : t('timer.min', { n: m }));
    return b;
  });
  const el = h('div', { className: 'time-picker', role: 'group', 'aria-label': label || t('vote.timeLimit') },
    h('div', { className: 'time-picker__row' }, less, face, more),
    h('div', { className: 'pana-toggle-button-group time-picker__presets' }, chips));

  function set(m) {
    value = m;
    clock.textContent = m === 0 ? t('vote.noLimit') : clockText(m * 60);
    clock.classList.toggle('time-picker__clock--none', m === 0);
    face.classList.toggle('time-picker__face--none', m === 0);
    less.disabled = m <= (noLimit ? 0 : 1);
    more.disabled = m >= max;
    for (const b of chips) b.setAttribute('aria-pressed', String(Number(b.dataset.minutes) === m));
  }
  set(value);
  return { el, minutes: () => value, set };
}

// stepper({ t, label, value, min, max }) -> { field, value(), input }
// A NumberInput between − and + IconButtons, with its Field label.
export function stepper({ label, value, min = 1, max = 20, lessLabel, moreLabel }) {
  const id = newId('stepper');
  const input = h('input', {
    className: 'pana-text-input__input pana-number-input__input', id, type: 'text', inputmode: 'numeric',
    role: 'spinbutton', 'aria-valuemin': String(min), 'aria-valuemax': String(max),
    'aria-valuenow': String(value), value: String(value), autocomplete: 'off',
  });
  const read = () => stepCount(Number(input.value), 0, { min, max });
  const put = (n) => {
    input.value = String(n);
    input.setAttribute('aria-valuenow', String(n));
    less.disabled = n <= min;
    more.disabled = n >= max;
  };
  const less = iconButton('minus-sign', lessLabel, () => put(stepCount(read(), -1, { min, max })));
  const more = iconButton('add-01', moreLabel, () => put(stepCount(read(), 1, { min, max })));
  input.addEventListener('change', () => put(read()));
  input.addEventListener('blur', () => put(read()));
  put(value);
  const field = h('div', { className: 'pana-field stepper' },
    h('div', { className: 'pana-field__labels' }, h('label', { className: 'pana-field__label', for: id }, label)),
    h('div', { className: 'pana-field__control stepper__row' }, less,
      h('div', { className: 'pana-text-input pana-number-input stepper__input' }, input), more));
  return { field, input, value: read };
}
