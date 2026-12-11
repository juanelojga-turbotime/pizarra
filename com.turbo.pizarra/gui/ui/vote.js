// Voting (whiteboard-frontend.md, section 10, "Voting mode"; whiteboard-product.md,
// 6.14): the vote dialog, the voting bar, voting mode and the results.
//
// The `vote` object comes with every pull and sync reply and with each vote
// call's answer. While a round runs it holds only my own votes (`mine`, `left`);
// after it ends, only totals. Voting mode is a mode of the board, not a tool: a
// click votes instead of selecting. Vote calls are events outside the store and
// the history, so undo never touches votes. A round may have a time limit: the
// clock pill counts down from `ends_in` and the round ends by itself at zero
// (step 14). Since #169 everyone stays in voting mode until the round ends (no
// "Leave vote"), the bar holds only the prompt, the votes left and "End vote",
// and the time is in a clock pill of its own at the top right of the board.
import { h } from './dom.js';
import { icon } from '../icons.js';
import { openPanel, textField } from './panel.js';
import { toast, toastError } from './notices.js';
import { MAX_PROMPT, VOTES_EACH, MAX_VOTES_EACH, VOTE_MINUTES, MAX_VOTE_MINUTES } from '../limits.js';
import { VOTABLE, tintOf, topIds, winnerIds } from '../canvas/draw/vote.js';
import { makeDeadline, clockText, phaseOf } from '../votetimer.js';
import { clockPill, resultsText } from '../votemode.js';

// The dialog that starts a round: a prompt, the votes each person gets and the
// time limit: a "Time limit" Switch, on by default, with the minutes beside it
// (3 unless changed). Off hides the minutes and starts an untimed round; on
// again brings back the last value (#169).
export function openVoteDialog({ t, api, boardId, onStarted }) {
  const prompt = textField({ label: t('vote.prompt'), value: '', maxLength: MAX_PROMPT, autofocus: true });
  prompt.input.placeholder = t('vote.promptHint');
  const each = textField({ label: t('vote.each'), value: String(VOTES_EACH), type: 'number' });
  Object.assign(each.input, { min: 1, max: MAX_VOTES_EACH, step: 1, inputMode: 'numeric' });
  const helper = h('p', { className: 'panel-text' }, t('vote.help', { max: MAX_VOTES_EACH }));
  const minutes = textField({ label: t('vote.minutes'), value: String(VOTE_MINUTES), type: 'number' });
  Object.assign(minutes.input, { min: 1, max: MAX_VOTE_MINUTES, step: 1, inputMode: 'numeric' });
  const limit = h('input', { type: 'checkbox', role: 'switch', className: 'pana-switch pana-switch--sm', checked: true });
  limit.checked = true;
  const limitRow = h('label', { className: 'pana-switch-field' }, limit,
    h('span', { className: 'pana-switch-field__labels' },
      h('span', { className: 'pana-switch-field__label' }, t('vote.time_limit'))));
  const timeHelp = h('p', { className: 'panel-text' }, t('vote.minutesHelp', { max: MAX_VOTE_MINUTES }));
  const timeBox = h('div', { className: 'vote-form__time' }, minutes.field, timeHelp);
  // Off hides the minutes; the field keeps its value, so on again brings it back.
  limit.addEventListener('change', () => { timeBox.hidden = !limit.checked; });
  const submit = h('button', { type: 'submit', className: 'pana-button pana-button--primary' }, t('vote.start'));
  const cancel = h('button', { type: 'button', className: 'pana-button pana-button--secondary' }, t('common.cancel'));
  const form = h('form', { className: 'panel-form vote-form', novalidate: true, id: `vote-form-${boardId}` },
    prompt.field, each.field, helper, limitRow, timeBox);
  const panel = openPanel({ title: t('vote.title'), body: form, footer: [cancel, submit], t });
  submit.setAttribute('form', form.id);
  cancel.addEventListener('click', () => panel.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = prompt.input.value.trim();
    const n = Number(each.input.value);
    if (!text) { prompt.input.focus(); return; }
    if (!Number.isInteger(n) || n < 1 || n > MAX_VOTES_EACH) { each.input.focus(); each.input.select(); return; }
    const m = limit.checked ? Number(minutes.input.value) : 0;
    if (!Number.isInteger(m) || m < 0 || m > MAX_VOTE_MINUTES || (limit.checked && m < 1)) {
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
//   onRound(vote) with every new vote object, before voting mode changes, so
//   the board can send what was typed before the round (votemode.js, grace send).
// readOnly: the phone view, which shows the bar and the results but cannot vote
// (whiteboard-frontend.md, section 10).
// textOf(id): an element's text, for the "Most votes: …" line.
export function makeVoting({ t, api, boardId, canEdit, onMode, onChange, onTimeUp = () => {}, onRound = () => {},
  textOf = () => '', readOnly = false }) {
  let vote = null;        // the last vote object, with my calls applied
  let me = '';
  let myColor = '';       // my colour on this board, as the host gives it (pull's my_color)
  let mode = false;
  let pending = 0;        // vote calls not answered yet: pulls do not overwrite their effect
  let queue = Promise.resolve();
  let top = new Set();
  let winners = new Set();
  const deadline = makeDeadline();
  const closingDeadline = makeDeadline(); // everyone here voted: when the round closes
  let tick = null;        // the one-second interval of a timed round's countdown
  let shownPhase = null;  // the countdown phase the bar was last built for
  // The clock pill at the top right of the board (#169). One element, updated
  // in place each second; hidden when there is nothing to show.
  const pillText = h('span', { className: 'board-vote-clock__time' });
  const pillEl = h('div', { className: 'board-vote-clock', role: 'timer', 'aria-live': 'off', hidden: true }, pillText);

  const running = () => !!vote && !vote.ended;
  const timeLeft = () => (running() ? deadline.left() : null);
  const phaseNow = () => { const s = timeLeft(); return s === null ? null : phaseOf(s); };
  const closingLeft = () => (running() ? closingDeadline.left() : null);

  // What the clock pill shows now (votemode.js, clockPill), drawn in place.
  function renderPill() {
    const pill = clockPill({ running: running(), left: timeLeft(), closing: closingLeft() });
    pillEl.hidden = pill.kind === 'hidden';
    pillEl.className = `board-vote-clock board-vote-clock--${pill.kind}`;
    if (pill.kind === 'up') pillText.textContent = t('vote.timeUp');
    else if (pill.kind === 'closing') pillText.textContent = t('vote.closing', { time: clockText(pill.seconds) });
    else if (pill.kind !== 'hidden') pillText.textContent = clockText(pill.seconds);
    return pillEl;
  }

  // The countdown each second while a timed or closing round runs. Only the
  // clock pill changes in place; the bar is built again only when the phase
  // changes ("End vote" goes at "Time is up"). At 0 it asks for a pull.
  function syncTick() {
    const want = running() && (deadline.timed() || closingDeadline.timed());
    if (want && tick === null) {
      tick = setInterval(() => {
        const closing = closingLeft();
        if (closing !== null && closing <= 0) onTimeUp();
        renderPill();
        if (!deadline.timed()) return;
        const phase = phaseNow();
        if (phase === 'up') onTimeUp();
        if (phase !== shownPhase) onChange();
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
  // automatic, so a late joiner votes at once, and nobody leaves it until the
  // round ends (#169).
  function set(next) {
    vote = next || null;
    onRound(vote);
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
    renderPill();
    if (!running()) setMode(false);
    else if (!readOnly) setMode(true);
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
        renderPill();
      }
      return;
    }
    set(next);
  }

  function enter() {
    if (!running() || readOnly) return;
    setMode(true);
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
    openVoteDialog({ t, api, boardId, onStarted: (v) => set(v) });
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
  // while its results are on the board. While a round runs it holds only the
  // prompt, the votes left and "End vote" (#169); the time is in the clock pill.
  function bar() {
    if (!vote) return null;
    const actions = [];
    const btn = (label, kind, fn) => {
      const b = h('button', { type: 'button', className: `pana-button pana-button--${kind} pana-button--sm` }, label);
      b.addEventListener('click', fn);
      actions.push(b);
    };
    let line;
    const phase = phaseNow();
    shownPhase = phase;
    if (readOnly) {
      line = running() ? t('vote.phone') : (resultsLine() || t('vote.noVotes'));
    } else if (running()) {
      line = vote.left > 0 ? t('vote.left', { left: vote.left, each: vote.votes_each }) : t('vote.noneLeft');
      // At 0:00 the round has ended on the server; the pull brings the results.
      if (vote.can_end && phase !== 'up') btn(t('vote.end'), 'primary', end);
    } else {
      line = resultsLine() || t('vote.noVotes');
      if (canEdit()) btn(t('vote.clear'), 'secondary', clear);
    }
    return h('div', { className: 'pana-banner-frame board-vote-bar', role: 'status' },
      h('div', { className: 'pana-banner pana-banner--info' },
        h('div', { className: 'pana-banner__icon-wrap' }, icon('checkmark-circle-02', 'pana-icon pana-banner__icon')),
        h('div', { className: 'pana-banner__content' },
          h('div', { className: 'pana-banner__title' }, vote.prompt),
          h('div', { className: 'pana-banner__description' }, line)),
        h('div', { className: 'pana-banner__end' }, actions)));
  }

  // "Vote ended. Most votes: <text> (5)", or "…, tied: …" (votemode.js).
  function resultsLine() {
    return resultsText(t, vote.totals || {}, textOf, winners);
  }

  return {
    fromReply,
    set,
    cast,
    enter,
    bar,
    clock: renderPill,
    button: renderButton,
    mode: () => mode,
    // My people colour on this board, for the hearts and the heart cursor.
    tint: () => myColor || tintOf(me),
    busy: () => pending > 0,
    timeLeft,
    destroy: () => { if (tick !== null) clearInterval(tick); tick = null; },
    running,
    state: () => vote,
    // What the overlay draws: my hearts while a round runs, totals after.
    draw: () => {
      if (!vote) return null;
      if (running()) return { mine: vote.mine || {}, tint: myColor || tintOf(me), totals: null, top };
      return { mine: null, tint: null, totals: vote.totals || {}, top, winners };
    },
  };
}
