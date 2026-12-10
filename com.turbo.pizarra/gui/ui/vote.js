// Voting (whiteboard-frontend.md, section 10, "Voting mode"; whiteboard-product.md,
// 6.14): the vote dialog, the voting bar, voting mode and the results.
//
// The `vote` object comes with every pull and sync reply and with each vote
// call's answer. While a round runs it holds only my own votes (`mine`, `left`);
// after it ends, only totals. Voting mode is a mode of the board, not a tool: a
// click votes instead of selecting. Vote calls are events outside the store and
// the history, so undo never touches votes. A round may have a time limit: the
// bar counts down from `ends_in` and the round ends by itself at zero (step 14).
import { h } from './dom.js';
import { icon } from '../icons.js';
import { openPanel, textField } from './panel.js';
import { toast, toastError } from './notices.js';
import { MAX_PROMPT, VOTES_EACH, MAX_VOTES_EACH, VOTE_MINUTES, MAX_VOTE_MINUTES } from '../limits.js';
import { VOTABLE, tintOf, topIds, winnerIds } from '../canvas/draw/vote.js';
import { makeDeadline, clockText, phaseOf } from '../votetimer.js';

// The dialog that starts a round: a prompt, the votes each person gets and the
// time limit (3 minutes unless changed, or none).
export function openVoteDialog({ t, api, boardId, onStarted }) {
  const prompt = textField({ label: t('vote.prompt'), value: '', maxLength: MAX_PROMPT, autofocus: true });
  prompt.input.placeholder = t('vote.promptHint');
  const each = textField({ label: t('vote.each'), value: String(VOTES_EACH), type: 'number' });
  Object.assign(each.input, { min: 1, max: MAX_VOTES_EACH, step: 1, inputMode: 'numeric' });
  const helper = h('p', { className: 'panel-text' }, t('vote.help', { max: MAX_VOTES_EACH }));
  const minutes = textField({ label: t('vote.minutes'), value: String(VOTE_MINUTES), type: 'number' });
  Object.assign(minutes.input, { min: 1, max: MAX_VOTE_MINUTES, step: 1, inputMode: 'numeric' });
  const noLimit = h('input', { type: 'checkbox', role: 'switch', className: 'pana-switch pana-switch--sm' });
  const noLimitRow = h('label', { className: 'pana-switch-field' }, noLimit,
    h('span', { className: 'pana-switch-field__labels' },
      h('span', { className: 'pana-switch-field__label' }, t('vote.noLimit'))));
  const timeHelp = h('p', { className: 'panel-text' }, t('vote.minutesHelp', { max: MAX_VOTE_MINUTES }));
  noLimit.addEventListener('change', () => { minutes.input.disabled = noLimit.checked; });
  const submit = h('button', { type: 'submit', className: 'pana-button pana-button--primary' }, t('vote.start'));
  const cancel = h('button', { type: 'button', className: 'pana-button pana-button--secondary' }, t('common.cancel'));
  const form = h('form', { className: 'panel-form vote-form', novalidate: true, id: `vote-form-${boardId}` },
    prompt.field, each.field, helper, minutes.field, noLimitRow, timeHelp);
  const panel = openPanel({ title: t('vote.title'), body: form, footer: [cancel, submit], t });
  submit.setAttribute('form', form.id);
  cancel.addEventListener('click', () => panel.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = prompt.input.value.trim();
    const n = Number(each.input.value);
    if (!text) { prompt.input.focus(); return; }
    if (!Number.isInteger(n) || n < 1 || n > MAX_VOTES_EACH) { each.input.focus(); each.input.select(); return; }
    const m = noLimit.checked ? 0 : Number(minutes.input.value);
    if (!Number.isInteger(m) || m < 0 || m > MAX_VOTE_MINUTES || (!noLimit.checked && m < 1)) {
      minutes.input.focus(); minutes.input.select(); return;
    }
    submit.setAttribute('aria-busy', 'true');
    try {
      const reply = await api.startVote(boardId, text, n, m);
      panel.close();
      onStarted(reply.vote);
    } catch (err) {
      toastError(t, err);
    } finally {
      submit.removeAttribute('aria-busy');
    }
  });
  setTimeout(() => prompt.input.focus(), 50);
  return panel;
}

// The voting controller of one open board.
//   canEdit() -> bool; onMode(on) when voting mode starts or stops;
//   onChange() when the bar or the votes on the overlay must be drawn again;
//   onTimeUp() each second while a timed round shows 0:00, to ask for a pull
//   (the round has ended on the server; its totals come with that pull).
// readOnly: the phone view, which shows the bar and the results but cannot vote
// (whiteboard-frontend.md, section 10).
// textOf(id): an element's short text, for the "Winner: …" line.
export function makeVoting({ t, api, boardId, canEdit, onMode, onChange, onTimeUp = () => {}, textOf = () => '', readOnly = false }) {
  let vote = null;        // the last vote object, with my calls applied
  let me = '';
  let myColor = '';       // my colour on this board, as the host gives it (pull's my_color)
  let mode = false;
  let left = null;        // the round id I left with "Leave vote", so a pull does not bring me back
  let pending = 0;        // vote calls not answered yet: pulls do not overwrite their effect
  let queue = Promise.resolve();
  let top = new Set();
  let winners = new Set();
  const deadline = makeDeadline();
  const closingDeadline = makeDeadline(); // everyone here voted: when the round closes
  let tick = null;        // the one-second interval of a timed round's countdown
  let clockEl = null;     // the bar's clock, updated in place by the tick
  let closingEl = null;   // the bar's "Closing in N s", updated in place by the tick
  let shownPhase = null;  // the countdown phase the bar was last built for

  const running = () => !!vote && !vote.ended;
  const timeLeft = () => (running() ? deadline.left() : null);
  const phaseNow = () => { const s = timeLeft(); return s === null ? null : phaseOf(s); };
  const closingLeft = () => (running() ? closingDeadline.left() : null);
  const closingText = () => t('vote.closing', { n: Math.ceil(closingLeft()) });

  // The countdown each second while a timed round runs. Only the clock's text
  // changes in place, so the bar's buttons keep focus and clicks; the bar is
  // built again only when the phase changes (warning colour, "Time is up").
  // The closing countdown ticks the same way, and asks for a pull at 0.
  function syncTick() {
    const want = running() && (deadline.timed() || closingDeadline.timed());
    if (want && tick === null) {
      tick = setInterval(() => {
        const closing = closingLeft();
        if (closing !== null) {
          if (closing <= 0) onTimeUp();
          if (closingEl && closingEl.isConnected) closingEl.textContent = closingText();
        }
        if (!deadline.timed()) return;
        const phase = phaseNow();
        if (phase === 'up') onTimeUp();
        if (phase !== shownPhase || !clockEl || !clockEl.isConnected) onChange();
        else if (phase !== 'up') clockEl.textContent = t('vote.timeLeft', { time: clockText(timeLeft()) });
      }, 1000);
    } else if (!want && tick !== null) {
      clearInterval(tick);
      tick = null;
    }
  }

  // The vote object without `ends_in` and `closing_in`, which change with every
  // poll; only whether the round is closing (a number or null) counts.
  const settled = (v) => (v ? JSON.stringify({ ...v, ends_in: undefined,
    closing_in: typeof v.closing_in === 'number' ? 0 : null }) : 'null');

  function setMode(on) {
    if (on === mode) return;
    mode = on;
    onMode(on);
    onChange();
  }

  // A new vote object from a reply or a call. Entering voting mode is
  // automatic for a round I have not left, so a late joiner votes at once.
  function set(next) {
    vote = next || null;
    top = vote && vote.ended ? topIds(vote.totals) : new Set();
    winners = vote && vote.ended ? winnerIds(vote.totals) : new Set();
    if (running()) {
      deadline.update(vote.id, vote.ends_in);
      closingDeadline.update(vote.id, vote.closing_in);
    } else {
      deadline.clear();
      closingDeadline.clear();
    }
    syncTick();
    if (!running()) setMode(false);
    else if (vote.id !== left && !readOnly) setMode(true);
    onChange();
  }

  function fromReply(reply) {
    if (reply.me) me = reply.me;
    if (reply.my_color) myColor = reply.my_color;
    if (pending) return; // my own vote calls answer with a fresher object
    const next = reply.vote || null;
    if (settled(next) === settled(vote)) {
      // Same round, same votes: only the deadline may need a nudge.
      if (next && !next.ended) {
        deadline.update(next.id, next.ends_in);
        closingDeadline.update(next.id, next.closing_in);
      }
      return;
    }
    set(next);
  }

  function enter() {
    if (!running() || readOnly) return;
    left = null;
    setMode(true);
  }

  function leave() {
    if (running()) left = vote.id;
    setMode(false);
  }

  // One vote (delta 1) or one taken back (delta -1) on element `el`. Calls go
  // one after another; my counter moves at once and the answer then sets it.
  function cast(el, delta) {
    if (!running() || !mode) return;
    if (timeLeft() === 0) { toast(t('vote.timeUp')); return; }
    if (!el || !VOTABLE.has(el.type)) { toast(t('error.not_votable')); return; }
    const have = (vote.mine && vote.mine[el.id]) || 0;
    if (delta > 0 && vote.left <= 0) { toast(t('error.no_votes_left')); return; }
    if (delta < 0 && !have) return;
    const mine = { ...vote.mine };
    if (have + delta > 0) mine[el.id] = have + delta; else delete mine[el.id];
    vote = { ...vote, mine, left: vote.left - delta };
    onChange();
    pending += 1;
    queue = queue.then(async () => {
      try {
        const reply = await api.vote(boardId, el.id, delta);
        pending -= 1;
        if (!pending) set(reply.vote);
      } catch (err) {
        pending -= 1;
        // The next pull puts my counter right again.
        toastError(t, err);
      }
    });
  }

  async function end() {
    try {
      set((await api.endVote(boardId)).vote);
    } catch (err) {
      // The round has already ended (its time ran out, or someone else ended
      // it): the next pull brings the results, so this is no error.
      if (err && err.code === 'no_vote') { onTimeUp(); return; }
      toastError(t, err);
    }
  }

  async function clear() {
    try {
      set((await api.clearVoteResults(boardId)).vote);
    } catch (err) {
      toastError(t, err);
    }
  }

  function start() {
    openVoteDialog({ t, api, boardId, onStarted: (v) => { left = null; set(v); } });
  }

  // The Vote button next to the toolbar: opens the dialog, or brings me back
  // to a running round. A viewer gets it only while a round runs.
  const button = h('button', { type: 'button', className: 'pana-button pana-button--secondary pana-button--sm board-vote-button' });
  button.addEventListener('click', () => {
    if (running()) enter(); else if (canEdit()) start();
  });

  // Its label is always "Vote", so the toolbar never moves when a round starts
  // (issue #42); a running round shows as a dot on the button and in its title.
  // A viewer's button keeps its place while hidden, for the same reason.
  function renderButton() {
    const show = !readOnly && (running() || canEdit());
    button.hidden = readOnly;
    button.classList.toggle('board-vote-button--away', !show);
    button.toggleAttribute('inert', !show);
    button.setAttribute('aria-hidden', show ? 'false' : 'true');
    button.replaceChildren(icon('checkmark-circle-02', 'pana-icon pana-icon--sm'), t('vote.button'));
    // "Click to vote" only while I am not voting already.
    const invite = running() && !mode;
    if (running()) button.append(h('span', { className: 'board-vote-button__live', 'aria-hidden': 'true' }));
    if (invite) button.title = t('vote.running'); else button.removeAttribute('title');
    button.setAttribute('aria-label', invite ? t('vote.running') : t('vote.button'));
    button.classList.toggle('board-vote-button--running', running());
    button.classList.toggle('board-vote-button--on', mode);
    return button;
  }

  // The voting bar: a Banner at the top of the board while a round runs, or
  // while its results are on the board.
  function bar() {
    if (!vote) return null;
    const actions = [];
    const btn = (label, kind, fn) => {
      const b = h('button', { type: 'button', className: `pana-button pana-button--${kind} pana-button--sm` }, label);
      b.addEventListener('click', fn);
      actions.push(b);
    };
    let line;
    if (readOnly) {
      line = running() ? t('vote.phone') : (Object.keys(vote.totals || {}).length ? t('vote.results') : t('vote.noVotes'));
    } else if (running()) {
      line = vote.left > 0 ? t('vote.left', { left: vote.left, each: vote.votes_each }) : t('vote.noneLeft');
      if (mode) btn(t('vote.leave'), 'secondary', leave); else btn(t('vote.button'), 'secondary', enter);
      // At 0:00 the round has ended on the server; the pull brings the results.
      if (vote.can_end && phaseNow() !== 'up') btn(t('vote.end'), 'primary', end);
    } else {
      line = Object.keys(vote.totals || {}).length ? t('vote.results') : t('vote.noVotes');
      if (canEdit()) btn(t('vote.clear'), 'secondary', clear);
    }
    const starter = running() && vote.started_by_name ? t('vote.startedBy', { name: vote.started_by_name }) : null;
    // Everyone here has used all their votes: the round closes in a few seconds.
    // Its own span, so the tick changes the number in place.
    const closing = running() && closingDeadline.timed()
      ? h('span', { className: 'board-vote-bar__closing' }, closingText()) : null;
    closingEl = closing;
    // A timed round: "2:41 left", then "Time is up" until the pull brings the results.
    const secs = timeLeft();
    const phase = secs === null ? null : phaseOf(secs);
    shownPhase = phase;
    // The clock: big and on its own, so everyone sees the time at a glance.
    const clock = phase === null ? null
      : h('span', { className: `board-vote-bar__clock board-vote-bar__clock--${phase}`, 'aria-live': 'off' },
        phase === 'up' ? t('vote.timeUp') : t('vote.timeLeft', { time: clockText(secs) }));
    clockEl = clock;
    const won = !running() && winners.size ? winnerLine() : null;
    const parts = [line, starter, won].filter(Boolean).join(' · ');
    // How to vote: one short line under the counter, only while I vote.
    const how = !readOnly && running() && mode
      ? h('div', { className: 'pana-banner__description board-vote-bar__how' }, t('vote.how')) : null;
    const kind = phase === 'warn' || phase === 'up' ? 'warning' : 'info';
    return h('div', { className: 'pana-banner-frame board-vote-bar', role: 'status' },
      h('div', { className: `pana-banner pana-banner--${kind}` },
        h('div', { className: 'pana-banner__icon-wrap' }, icon('checkmark-circle-02', 'pana-icon pana-banner__icon')),
        h('div', { className: 'pana-banner__content' },
          h('div', { className: 'pana-banner__title' }, vote.prompt),
          h('div', { className: 'pana-banner__description' }, closing ? [parts, ' · ', closing] : parts),
          how),
        clock,
        h('div', { className: 'pana-banner__end' }, actions)));
  }

  // "Winner: <text>", from the winning elements' text (the caller passes textOf).
  function winnerLine() {
    const names = [...winners].map((id) => textOf(id)).filter(Boolean).slice(0, 3);
    return names.length ? t('vote.winners', { names: names.join(', ') }) : null;
  }

  return {
    fromReply,
    set,
    cast,
    enter,
    leave,
    bar,
    button: renderButton,
    mode: () => mode,
    busy: () => pending > 0,
    timeLeft,
    destroy: () => { if (tick !== null) clearInterval(tick); tick = null; },
    running,
    state: () => vote,
    // What the overlay draws: my dots while a round runs, totals after.
    draw: () => {
      if (!vote) return null;
      if (running()) return { mine: vote.mine || {}, tint: myColor || tintOf(me), totals: null, top };
      return { mine: null, tint: null, totals: vote.totals || {}, top, winners };
    },
  };
}
