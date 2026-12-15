// The "Vote results" dialog (#214) and past votes (#216): whiteboard-frontend.md,
// section 10, "The results dialog" and "Past votes"; mockups R1215Results and
// R1215PastVotes. One Dialog (BottomSheet when narrow) with two tabs, "This
// vote" and "Past votes · n"; a past vote opens read-only in the same view,
// with a back button and "Show on board". Only totals: never who voted.
// rankRows, endLine, whenText and pastTop have no DOM: tests drive them.
import { h } from './dom.js';
import { icon } from '../icons.js';
import { openPanel } from './panel.js';
import { toastError } from './notices.js';
import { winnerIds } from '../canvas/draw/vote.js';
import { ideaName } from '../votemode.js';

export const FIRST_ROWS = 5;

// "1 person" / "5 people" without a plural engine: a key and its `_one`.
export const counted = (t, key, n) => t(n === 1 ? `${key}_one` : key, { n });

// The ideas with votes, highest first; ties by name, then id, so every browser
// shows the same order. share: the total over the highest total (0 to 1).
export function rankRows(totals, textOf) {
  const winners = winnerIds(totals || {});
  const rows = Object.entries(totals || {}).filter(([, n]) => n > 0)
    .map(([id, n]) => ({ id, n, name: ideaName(textOf(id)), winner: winners.has(id) }));
  rows.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
  const top = rows.length ? rows[0].n : 0;
  let place = 0;
  let last = null;
  rows.forEach((r, i) => {
    if (r.n !== last) { place = i + 1; last = r.n; }
    r.place = place;
    r.share = top ? r.n / top : 0;
  });
  return rows;
}

// A time of day in my language: "10:24".
const timeOf = (seconds, lang) => new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' })
  .format(new Date(seconds * 1000));

// When a past vote ended: "Today, 10:21", else "Tue 9 Dec, 16:02".
export function whenText(t, seconds, lang = 'en', now = Date.now()) {
  if (!seconds) return '';
  const d = new Date(seconds * 1000);
  const today = new Date(now);
  if (d.toDateString() === today.toDateString()) return t('vote.today', { time: timeOf(seconds, lang) });
  const day = new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  return `${day}, ${timeOf(seconds, lang)}`;
}

// "5 people voted · 15 votes · ended by the timer at 10:24".
export function endLine(t, vote, lang = 'en') {
  const parts = [counted(t, 'vote.peopleVoted', vote.people || 0), counted(t, 'vote.votesCount', vote.votes || 0)];
  if (vote.ended_at) {
    const key = { time: 'vote.endedTimer', all_voted: 'vote.endedAll' }[vote.end_reason] || 'vote.endedEarly';
    parts.push(t(key, { time: timeOf(vote.ended_at, lang) }));
  }
  return parts.join(' · ');
}

// A past vote's line: "Lighthouse", or "Weekly report, tied with Old dashboard".
export function pastTop(t, totals, textOf) {
  const rows = rankRows(totals, textOf).filter((r) => r.winner);
  if (!rows.length) return t('vote.nobody');
  const names = rows.map((r) => r.name || '…');
  if (names.length === 1) return names[0];
  return t('vote.tiedWith', { name: names[0], others: names.slice(1, 3).join(', ') });
}

// The ranked list of one round.
function resultsView(t, vote, textOf, lang) {
  const rows = rankRows(vote.totals, textOf);
  const list = h('ol', { className: 'vote-results__list' });
  const row = (r) => h('li', { className: `vote-results__row${r.winner ? ' vote-results__row--winner' : ''}` },
    h('span', { className: 'vote-results__place' }, String(r.place)),
    h('span', { className: 'vote-results__idea' },
      h('span', { className: 'vote-results__name' }, r.name || '…'),
      r.winner ? h('span', { className: 'pana-badge pana-badge--sm pana-badge--success' }, `★ ${t('vote.mostVotes')}`) : null),
    h('span', { className: 'vote-results__bar', 'aria-hidden': 'true' },
      h('span', { className: 'vote-results__fill', style: { width: `${Math.round(r.share * 100)}%` } })),
    h('span', { className: 'vote-results__count' }, String(r.n)));
  list.append(...rows.slice(0, FIRST_ROWS).map(row));
  let more = null;
  if (rows.length > FIRST_ROWS) {
    more = h('button', { type: 'button', className: 'pana-link vote-results__more' },
      t('vote.showAll', { n: rows.length }));
    more.addEventListener('click', () => { list.append(...rows.slice(FIRST_ROWS).map(row)); more.remove(); });
  }
  return h('div', { className: 'vote-results' },
    h('h3', { className: 'vote-results__question' }, vote.prompt || t('vote.untitled')),
    h('p', { className: 'panel-text vote-results__meta' }, endLine(t, vote, lang)),
    rows.length ? list : h('p', { className: 'panel-text' }, t('vote.nobody')), more);
}

// openResults({ t, api, boardId, vote, textOf, canEdit, running, tab, onShown, onClear })
//   vote: the round on the board (ended), or null; tab: 'this' or 'past'.
//   running(): whether a round runs now ("Show on board" is greyed out then).
//   onShown(vote): the answer of show_vote_results; onClear(): "Clear from board".
export function openResults({ t, api, boardId, vote = null, textOf, canEdit, running = () => false,
  tab = 'this', onShown = () => {}, onClear = () => {} }) {
  const lang = document.documentElement.lang || 'en';
  let past = null; // the list once loaded
  const item = (value, label) => h('button', { type: 'button', role: 'radio', className: 'pana-segmented__item',
    'data-value': value, 'aria-checked': 'false', tabindex: '-1' }, label);
  const thisTab = item('this', t('vote.tabThis'));
  const pastTab = item('past', t('vote.tabPastPlain'));
  const tabs = h('div', { className: 'pana-segmented pana-segmented--fill vote-results__tabs', role: 'radiogroup',
    'aria-label': t('vote.resultsTitle') }, vote ? thisTab : null, pastTab);
  const view = h('div', { className: 'vote-results__view' });
  const clear = h('button', { type: 'button', className: 'pana-button pana-button--secondary' }, t('vote.clear'));
  const show = h('button', { type: 'button', className: 'pana-button pana-button--secondary' }, t('vote.showOnBoard'));
  const done = h('button', { type: 'button', className: 'pana-button pana-button--primary' }, t('vote.done'));
  const panel = openPanel({ title: t('vote.resultsTitle'), body: h('div', { className: 'vote-results-panel' }, tabs, view),
    footer: [clear, show, done], t, form: false, width: 520 });
  done.addEventListener('click', () => panel.close());
  clear.addEventListener('click', () => { onClear(); panel.close(); });

  const mark = (value) => {
    for (const b of [thisTab, pastTab]) {
      const on = b.dataset.value === value;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  };
  const footer = ({ canClear = false, canShow = false } = {}) => {
    clear.hidden = !canClear;
    show.hidden = !canShow;
  };

  function openThis() {
    panel.setBack(null);
    mark('this');
    view.replaceChildren(resultsView(t, vote, textOf, lang));
    footer({ canClear: canEdit() });
  }

  function openOne(round) {
    view.replaceChildren(resultsView(t, round, textOf, lang));
    panel.setBack(() => openPast(), t('vote.backToPast'));
    footer({ canShow: canEdit() && !round.shown });
    show.disabled = running();
    show.title = running() ? t('vote.read_only') : '';
    show.onclick = async () => {
      show.setAttribute('aria-busy', 'true');
      try {
        const reply = await api.showVoteResults(boardId, round.id);
        onShown(reply.vote);
        panel.close();
      } catch (err) {
        toastError(t, err);
      } finally {
        show.removeAttribute('aria-busy');
      }
    };
  }

  function drawPast() {
    if (!past.length) {
      view.replaceChildren(h('p', { className: 'panel-text vote-past__empty' }, t('vote.pastEmpty')));
      return;
    }
    const list = h('ul', { className: 'pana-list pana-list--divided vote-past' }, past.map((r) => {
      const b = h('button', { type: 'button', className: 'vote-past__item' },
        h('span', { className: 'vote-past__when' }, whenText(t, r.ended_at, lang)),
        h('span', { className: 'vote-past__question' }, r.prompt || t('vote.untitled')),
        h('span', { className: 'vote-past__top' }, pastTop(t, r.totals, textOf),
          r.votes ? h('span', { className: 'pana-badge pana-badge--sm' }, String(Math.max(...Object.values(r.totals), 0))) : null),
        h('span', { className: 'vote-past__meta' },
          `${counted(t, 'vote.people', r.people)} · ${counted(t, 'vote.votesCount', r.votes)}`),
        icon('arrow-right-01', 'pana-icon pana-icon--sm vote-past__go'));
      b.addEventListener('click', () => openOne(r));
      return h('li', { className: 'pana-list__item' }, b);
    }));
    view.replaceChildren(h('p', { className: 'panel-text' }, t('vote.pastIntro')), list);
  }

  // One list call per opening; the tab names its count as soon as it is in.
  const loading = api.listVotes(boardId).then((r) => {
    past = r.votes || [];
    pastTab.textContent = t('vote.tabPast', { n: past.length });
    return past;
  });
  loading.catch(() => {});

  async function openPast() {
    panel.setBack(null);
    mark('past');
    footer();
    if (!past) view.replaceChildren(h('p', { className: 'panel-text', 'aria-busy': 'true' }, t('common.loading')));
    try {
      await loading;
      if (pastTab.getAttribute('aria-checked') === 'true') drawPast();
    } catch (err) {
      toastError(t, err);
      view.replaceChildren(h('p', { className: 'panel-text' }, t('vote.pastEmpty')));
    }
  }

  tabs.addEventListener('change', (e) => (e.detail?.value === 'past' ? openPast() : openThis()));
  if (vote && tab !== 'past') openThis(); else openPast();
  return panel;
}
