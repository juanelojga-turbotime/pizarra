// The voting timer's clock (whiteboard-frontend.md, section 10, "Voting mode";
// whiteboard-product.md, 6.14). No DOM: tests drive it under node.
//
// The server answers `ends_in`, the whole seconds a round has left, so the
// clocks of the host and of each browser never have to agree. Each browser
// keeps its own deadline from the first answer, and moves it only when a later
// answer disagrees by more than DRIFT_MS, so the countdown does not jump back
// and forth with every poll.
import { VOTE_WARN_S } from './limits.js';

const DRIFT_MS = 2000;

// "2:41", "0:07", "12:00".
export function clockText(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// 'running', 'warn' (the last VOTE_WARN_S seconds) or 'up' (time is up).
export function phaseOf(seconds) {
  if (seconds <= 0) return 'up';
  return seconds <= VOTE_WARN_S ? 'warn' : 'running';
}

export function makeDeadline({ now = () => Date.now() } = {}) {
  let round = null;
  let at = null; // ms on my clock, or null: no time limit
  return {
    // The round id and its `ends_in` from an answer (null: no time limit).
    update(id, endsIn) {
      if (endsIn === null || endsIn === undefined) { round = id; at = null; return; }
      const next = now() + endsIn * 1000;
      if (id !== round || at === null || Math.abs(next - at) > DRIFT_MS) at = next;
      round = id;
    },
    clear() { round = null; at = null; },
    timed: () => at !== null,
    // Seconds left, never below 0; null without a time limit.
    left: () => (at === null ? null : Math.max(0, (at - now()) / 1000)),
  };
}
