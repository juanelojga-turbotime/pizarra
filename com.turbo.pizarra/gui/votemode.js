// Voting mode's rules (whiteboard-frontend.md, section 10, "Voting mode"; #169).
// No DOM here: tests drive every function under node.
//
// While a round runs the board is read-only for everyone: only votes change.
// When this browser first sees a running round it sends what was typed before
// (the open edit and unsent changes) once, in the server's 5-second grace
// window, and then nothing until the round ends.
import { VOTE_WARN_S } from './limits.js';
import { VOTABLE } from './canvas/draw/vote.js';

// Whether a `vote` object (pull's, sync's or a vote call's) is a running round.
const runs = (vote) => !!vote && !vote.ended;

// The read-only gate: true while a round runs, so the board takes no changes.
// The toolbar, the board menu, the keys and the text editor all ask it.
export function boardReadOnly(vote) {
  return runs(vote);
}

// The grace send. see(vote) on every vote object answers true the first time a
// round is seen running: the board then closes its open edit and lets the sync
// loop send it with every unsent change. maySend(vote), asked by the sync loop
// before each call, answers true once after that, so that one call carries the
// changes; after it, changes are not sent until the round ends. refused(code)
// says what a refused call means: 'lost' for `vote_running` (the changes are
// dropped and the Toast vote.change_lost shows), else null.
export function makeGraceSend() {
  let round = null;     // the running round already seen
  let allowance = false; // one call may still carry changes
  return {
    see(vote) {
      if (!runs(vote)) { round = null; allowance = false; return false; }
      if (vote.id === round) return false;
      round = vote.id;
      allowance = true;
      return true;
    },
    maySend(vote) {
      if (!runs(vote)) return true;
      if (vote.id === round && allowance) { allowance = false; return true; }
      // A round seen first by the sync loop itself, before the board saw it.
      if (vote.id !== round) { round = vote.id; return true; }
      return false;
    },
    refused: (code) => (code === 'vote_running' ? 'lost' : null),
  };
}

// What the clock pill at the top right shows, from the seconds left of a timed
// round (`left`, null without a time limit) and the seconds until the round
// closes because everyone has voted (`closing`, null when it is not closing):
//   { kind: 'hidden' }                       an untimed round, not closing, or no round
//   { kind: 'running' | 'warn', seconds }    the countdown; warn in the last VOTE_WARN_S
//   { kind: 'up' }                           "Time is up"
//   { kind: 'closing', seconds }             "Everyone has voted · 0:10", timed or not
export function clockPill({ running = true, left = null, closing = null } = {}) {
  if (!running) return { kind: 'hidden' };
  if (left !== null && left <= 0) return { kind: 'up' };
  if (closing !== null && closing !== undefined) return { kind: 'closing', seconds: Math.max(0, closing) };
  if (left === null || left === undefined) return { kind: 'hidden' };
  return { kind: left <= VOTE_WARN_S ? 'warn' : 'running', seconds: left };
}

// The pointer in voting mode at one board point: 'take-back' over one of my
// hearts, 'heart' over a sticky, shape or text box while I have votes left,
// 'default' everywhere else (arrows, sections, tables, empty board, no votes
// left, the time up), so it never promises a vote it cannot give.
//   onMyHeart: the point is on one of my hearts; el: the element under it or null.
export function voteCursor({ vote, onMyHeart = false, el = null, timeUp = false }) {
  if (!runs(vote) || timeUp) return 'default';
  if (onMyHeart) return 'take-back';
  if (el && VOTABLE.has(el.type) && (vote.left || 0) > 0) return 'heart';
  return 'default';
}

// An idea's name in the results text: the first line of its text, at most 40
// characters.
export function ideaName(text, max = 40) {
  const line = String(text || '').split('\n')[0].trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

// The results text of the bar, from the totals and textOf(id) -> the element's
// text: "Vote ended. Most votes: <name> (5)" for one winner, "Vote ended. Most
// votes, tied: <name>, <name> (4)" for a tie, at most three names. Null when
// nobody voted. Never "Winner".
export function resultsText(t, totals, textOf, winners) {
  const ids = [...winners];
  if (!ids.length) return null;
  const n = totals[ids[0]];
  const names = ids.map((id) => ideaName(textOf(id))).filter(Boolean).slice(0, 3).join(', ');
  const key = ids.length > 1 ? 'vote.winners_tied' : 'vote.winners';
  return t(key, { names, n });
}
