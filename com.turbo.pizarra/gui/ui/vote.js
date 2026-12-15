// Voting (whiteboard-frontend.md, section 10, "Voting mode"; whiteboard-product.md,
// 6.14): the vote dialog, the voting bar, voting mode and the results.
//
// The `vote` object comes with every pull and sync reply and with each vote
// call's answer. While a round runs it holds only my own votes (`mine`, `left`);
// after it ends, only totals. Voting mode is a mode of the board, not a tool: a
// click votes instead of selecting. Vote calls are events outside the store and
// the history, so undo never touches votes. A round may have a time limit: the
// clock pill counts down from `ends_in` and the round ends by itself at zero
// (step 14). Since #169 everyone stays in voting mode until the round ends.
// Since #215 (15 Dec 2026) one bar holds the whole round: the question, my
// votes left as hearts, the clock pill (the board timer's look) and "End for
// all" for the starter, or "Started by …" for everyone else (#210).
import { h } from './dom.js';
import { icon } from '../icons.js';
import { openPanel, textField } from './panel.js';
import { toast, toastError } from './notices.js';
import { confirmAction } from './confirm.js';
import { timePicker, stepper } from './timepicker.js';
import { MAX_PROMPT, VOTES_EACH, MAX_VOTES_EACH, VOTE_MINUTES, MAX_VOTE_MINUTES } from '../limits.js';
import { VOTABLE, tintOf, topIds, winnerIds } from '../canvas/draw/vote.js';
import { makeDeadline, clockText, phaseOf } from '../votetimer.js';
import { clockPill, resultsText } from '../votemode.js';

// Hearts in the bar for my votes left: one per vote up to this many, else
// only the "n left" text.
export const BAR_HEARTS = 10;

// "Start a vote" (#209, #211, #212; mockup R1215StartVote): ready to start as
// it opens. The question is optional, with a placeholder only; votes each is a
// − n + stepper; the time limit is the shared time picker (No limit, 1, 3, 5,
// 10 min; 3:00 by default). "Past votes (n)" shows once the board has some.
export function openVoteDialog({ t, api, boardId, onStarted, onPast = null }) {
  const prompt = textField({ label: t('vote.prompt'), value: '', maxLength: MAX_PROMPT });
  prompt.input.placeholder = t('vote.promptHint');
  const each = stepper({ label: t('vote.each'), value: VOTES_EACH, min: 1, max: MAX_VOTES_EACH,
    lessLabel: t('vote.fewer'), moreLabel: t('vote.more') });
  const time = timePicker({ t, minutes: VOTE_MINUTES, presets: [0, 1, 3, 5, 10], noLimit: true,
    max: MAX_VOTE_MINUTES, label: t('vote.timeLimit') });
  const timeField = h('div', { className: 'pana-field' },
    h('div', { className: 'pana-field__labels' }, h('span', { className: 'pana-field__label' }, t('vote.timeLimit'))),
    time.el);
  const hint = h('p', { className: 'panel-text vote-form__hint' }, t('vote.secret'));
  const submit = h('button', { type: 'submit', className: 'pana-button pana-button--primary' }, t('vote.start'));
  const cancel = h('button', { type: 'button', className: 'pana-button pana-button--secondary' }, t('common.cancel'));
  const past = h('button', { type: 'button', className: 'pana-link vote-form__past', hidden: true });
  // Local (Camila, 15 Dec 2026), after Figma's voting setup: the question on
  // top, then "Votes per person" as one row (label left, − n + right), then the
  // timer; one short line of copy.
  each.field.classList.add('vote-form__row');
  timeField.classList.add('vote-form__time');
  const form = h('form', { className: 'panel-form vote-form', novalidate: true, id: `vote-form-${boardId}` },
    prompt.field, h('div', { className: 'vote-form__group pana-card' }, each.field, timeField), hint);
  const panel = openPanel({ title: t('vote.title'), body: form, footer: onPast ? [past, cancel, submit] : [cancel, submit], t });
  submit.setAttribute('form', form.id);
  cancel.addEventListener('click', () => panel.close());
  if (onPast) {
    past.addEventListener('click', () => { panel.close(); onPast(); });
    api.listVotes(boardId).then((r) => {
      const n = (r.votes || []).length;
      if (!n) return;
      past.textContent = t('vote.pastLink', { n });
      past.hidden = false;
    }).catch(() => {});
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const n = each.value();
    const m = time.minutes();
    submit.setAttribute('aria-busy', 'true');
    try {
      const reply = await api.startVote(boardId, prompt.input.value.trim(), n, m);
      panel.close();
      onStarted(reply.vote);
    } catch (err) {
      toastError(t, err);
    } finally {
      submit.removeAttribute('aria-busy');
    }
  });
  // "Start vote" has the focus, so Enter starts at once (#211).
  setTimeout(() => submit.focus(), 50);
  return panel;
}

// The text of the "End for all" confirm (#210): who still has votes left.
//   { waiting: [names], here: n } from the vote object of whoever can end.
export function endConfirmLines(t, vote) {
  const waiting = vote.waiting || [];
  const here = Math.max(vote.here || 0, waiting.length);
  const first = waiting.length
    ? t('vote.endWaiting', { n: waiting.length, total: here })
    : t('vote.endAllVoted');
  return { first, names: waiting.join(', '), last: t('vote.endNote') };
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
// onEnded(vote): a round this browser saw running has ended; the board opens
// the results dialog (#214). onResults({tab}): "Results" in the bar, "Past
// votes" in the start dialog.
export function makeVoting({ t, api, boardId, canEdit, onMode, onChange, onTimeUp = () => {}, onRound = () => {},
  textOf = () => '', readOnly = false, onEnded = () => {}, onResults = () => {} }) {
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
  // The clock pill in the vote bar (#215; before, apart at the top right of
  // the board). One element, updated in place each second, so the bar's
  // buttons keep their focus; hidden when there is nothing to show.
  const pillText = h('span', { className: 'board-vote-clock__time' });
  const pillEl = h('span', { className: 'timer-pill board-vote-clock', role: 'timer', 'aria-live': 'off', hidden: true },
    pillText);
  let pillIcon = null; // the clock icon, added when the bar is first drawn

  const running = () => !!vote && !vote.ended;
  const timeLeft = () => (running() ? deadline.left() : null);
  const phaseNow = () => { const s = timeLeft(); return s === null ? null : phaseOf(s); };
  const closingLeft = () => (running() ? closingDeadline.left() : null);

  // What the clock pill shows now (votemode.js, clockPill), drawn in place.
  function renderPill() {
    const pill = clockPill({ running: running(), left: timeLeft(), closing: closingLeft() });
    pillEl.hidden = pill.kind === 'hidden';
    pillEl.className = `timer-pill board-vote-clock board-vote-clock--${pill.kind}${
      pill.kind === 'warn' || pill.kind === 'up' || pill.kind === 'closing' ? ' timer-pill--warn' : ''}`;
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
    // A round I saw running has ended (its time, everyone voted, or "End for
    // all"): the results dialog opens for everyone here (#214).
    const endedNow = !!next && next.ended && !!vote && !vote.ended && vote.id === next.id;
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
    if (endedNow) onEnded(vote);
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

  // "End for all" asks first and names who still has votes left (#210).
  async function confirmEnd() {
    const lines = endConfirmLines(t, vote);
    const ok = await confirmAction({ t, title: t('vote.endTitle'), confirmLabel: t('vote.end'),
      cancelLabel: t('vote.keep'),
      text: h('span', { className: 'vote-end-confirm' },
        h('span', { className: 'vote-end-confirm__line' }, lines.first),
        lines.names ? h('strong', { className: 'vote-end-confirm__names' }, lines.names) : null,
        h('span', { className: 'vote-end-confirm__line' }, lines.last)) });
    if (ok && running()) await end();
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
    openVoteDialog({ t, api, boardId, onStarted: (v) => set(v), onPast: () => onResults({ tab: 'past' }) });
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
  // while results are on the board. While a round runs it holds the whole
  // round (#215): the question, my votes left as hearts, the clock pill, and
  // "End for all" for whoever may end it, else "Started by …".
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
    if (running()) {
      if (readOnly) line = t('vote.phone');
      else {
        const each = vote.votes_each || 0;
        const hearts = each <= BAR_HEARTS
          ? h('span', { className: 'board-vote-hearts', 'aria-hidden': 'true',
            style: { '--vote-tint': myColor || tintOf(me) } },
          Array.from({ length: each }, (_, i) => icon('favourite',
            `pana-icon pana-icon--sm board-vote-heart${i < vote.left ? ' board-vote-heart--left' : ''}`)))
          : null;
        line = h('span', { className: 'board-vote-left' }, hearts,
          vote.left > 0 ? t('vote.leftShort', { n: vote.left }) : t('vote.noneLeft'));
      }
      if (!pillIcon) { pillIcon = icon('clock-01', 'pana-icon pana-icon--sm'); pillEl.prepend(pillIcon); }
      actions.push(renderPill());
      // At 0:00 the round has ended on the server; the pull brings the results.
      if (vote.can_end && !readOnly && phase !== 'up') btn(t('vote.end'), 'primary', confirmEnd);
      else if (vote.started_by_name) {
        actions.push(h('span', { className: 'board-vote-starter' }, t('vote.startedBy', { name: vote.started_by_name })));
      }
    } else {
      line = resultsLine() || t('vote.noVotes');
      btn(t('vote.results'), 'secondary', () => onResults({ tab: 'this' }));
      if (canEdit() && !readOnly) btn(t('vote.clear'), 'secondary', clear);
    }
    return h('div', { className: `pana-banner-frame board-vote-bar${running() ? ' board-vote-bar--running' : ''}`, role: 'status' },
      h('div', { className: 'pana-banner pana-banner--info' },
        h('div', { className: 'pana-banner__icon-wrap' }, icon('checkmark-circle-02', 'pana-icon pana-banner__icon')),
        h('div', { className: 'pana-banner__content' },
          h('div', { className: 'pana-banner__title' }, vote.prompt || t('vote.untitled')),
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
    clear,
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
