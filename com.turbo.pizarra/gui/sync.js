// The sync loop (whiteboard-frontend.md, section 7). No DOM here: the clock, the
// API, whether the tab is hidden and the callbacks are passed in, so tests drive
// it under node.
//
// One request at a time per board. Changes go in a `sync` call 50 ms after they
// are queued; with nothing to send, a `pull` runs every second (every 4 s while
// the tab is hidden), and at once when Pana says data changed. A failed call is
// sent again after 1, 2, 4, then every 5 seconds; every change is safe to repeat.
import {
  BATCH_MS, PULL_MS, PULL_HIDDEN_MS, HINT_MS, BACKOFF_MS,
  MAX_CHANGES, MAX_FIELD_BYTES,
} from './limits.js';

// Errors that close the board (section 7, "Errors").
export const LEAVE = new Set(['not_member', 'board_in_trash', 'identity_mismatch', 'not_found']);
// Errors after which the call is sent again unchanged. Not `internal`: the
// host failed on these changes, and sending them again would fail the same way
// and hold up everything queued behind them.
export const RETRY = new Set(['offline', 'server_error']);

const utf8 = new TextEncoder();
// A change's size as the host counts it: `changes` travels as a JSON string,
// so its JSON is escaped once more (quotes, backslashes, new lines).
export const sizeOf = (change) => utf8.encode(JSON.stringify(JSON.stringify(change))).length - 2;
// Room for the rest of the field, under the host's cap.
const BATCH_BYTES = MAX_FIELD_BYTES - 1000;

export function makeSync({
  api, store, boardId, since = 0,
  phone = false,           // the read-only phone view: present, but it cannot vote
  holding = () => [],
  hidden = () => false,
  setTimer = setTimeout, clearTimer = clearTimeout, now = () => Date.now(),
  onReply = () => {},      // (reply) after every answer: role, presence
  beforeMerge = () => {},  // (changes) before the host's changes land: last looks of what goes
  onRefused = () => {},    // ([{id, code}]) changes the host refused
  onStatus = () => {},     // ('ok' | 'retrying' | 'offline')
  onLeave = () => {},      // (err) the board must close
  onReload = () => {},     // () the board must be loaded again; call resume(version)
  onError = () => {},      // (err, ids) a whole call was refused; ids it dropped
}) {
  let version = since;
  let timer = null;
  let inFlight = false;
  let stopped = false;
  let paused = false;
  let failures = 0;
  // Merge faults in a row. From the third, the status says "retrying": the
  // same changes keep failing, so nothing is saving (issue #178, part A).
  let mergeFaults = 0;
  const MERGE_FAULTS_SHOWN = 3;
  let lastHint = -Infinity;
  let status = 'ok';

  function setStatus(s) {
    if (s !== status) { status = s; onStatus(s); }
  }

  function presence() {
    return phone ? { holding: holding(), via: '', note: '', phone: true } : { holding: holding(), via: '', note: '' };
  }

  function schedule(ms) {
    if (stopped || paused || inFlight) return;
    if (timer !== null) clearTimer(timer);
    if (ms === undefined) {
      if (failures) ms = BACKOFF_MS[Math.min(failures, BACKOFF_MS.length) - 1];
      // A hidden tab pulls less, unless it holds something: a hold lasts only
      // HOLD_SECONDS after the last call that renewed it.
      else ms = store.hasPending() ? BATCH_MS : (hidden() && !holding().length ? PULL_HIDDEN_MS : PULL_MS);
    }
    timer = setTimer(tick, ms);
  }

  async function tick() {
    timer = null;
    if (stopped || paused || inFlight) return;
    inFlight = true;
    let sending = false;
    let merging = false;
    try {
      let reply;
      if (store.hasPending()) {
        sending = true;
        const batch = store.takeBatch(MAX_CHANGES, BATCH_BYTES, sizeOf);
        const tooBig = batch.filter((c) => sizeOf(c) > BATCH_BYTES);
        if (tooBig.length) {
          // One element over the cap can never be sent: refuse it on screen.
          const refused = tooBig.map((c) => ({ id: c.op === 'create' ? c.el.id : c.id, code: 'too_large' }));
          store.retry();
          store.discard(new Set(refused.map((r) => r.id)));
          onRefused(refused);
          inFlight = false;
          schedule(0);
          return;
        }
        reply = await api.sync(boardId, version, JSON.stringify(batch), presence());
      } else {
        reply = await api.pull(boardId, version, presence());
      }
      if (stopped) return;
      failures = 0;
      if (mergeFaults < MERGE_FAULTS_SHOWN) setStatus('ok');
      if (reply.reload) {
        if (sending) store.retry();
        paused = true;
        inFlight = false;
        onReply(reply);
        onReload();
        return;
      }
      // The reply's Board version is taken only once its changes are in: a
      // merge that fails pulls the same changes again (issue #178, part A).
      merging = true;
      beforeMerge(reply.changes || []);
      store.merge(reply.changes);
      merging = false;
      mergeFaults = 0;
      setStatus('ok');
      version = reply.version;
      if (sending) {
        store.confirm(reply.refused || []);
        if (reply.refused && reply.refused.length) onRefused(reply.refused);
      }
      onReply(reply);
    } catch (err) {
      if (stopped) return;
      if (merging) {
        // A fault here, not on the host: no notice. What was sent goes again
        // (every change is safe to repeat) and the changes are pulled again.
        // If it keeps failing, the status shows "retrying".
        console.error(err);
        if (sending) store.retry();
        mergeFaults += 1;
        // The reply itself came back (failures was set to 0): back off by the
        // faults in a row instead, so a merge that keeps failing waits longer.
        failures = mergeFaults;
        if (mergeFaults >= MERGE_FAULTS_SHOWN) setStatus('retrying');
        inFlight = false;
        schedule();
        return;
      }
      if (LEAVE.has(err.code)) {
        if (sending) store.retry();
        stop();
        onLeave(err);
        return;
      }
      if (err.code === 'share_ended') { stop(); return; }
      if (RETRY.has(err.code)) {
        if (sending) store.retry();
        failures += 1;
        setStatus(err.code === 'offline' ? 'offline' : 'retrying');
      } else {
        // limit_reached, too_large, bad_input, role_refused...: the whole call
        // is refused; undo it on screen and tell the person.
        const dropped = sending ? store.drop() : new Set();
        onError(err, dropped);
      }
    } finally {
      inFlight = false;
    }
    schedule();
  }

  function stop() {
    stopped = true;
    if (timer !== null) clearTimer(timer);
    timer = null;
  }

  return {
    start() { schedule(0); },
    stop,
    // Changes were queued: send them soon (unless a call is in flight; its
    // answer schedules the next one).
    kick() {
      if (!failures) schedule(BATCH_MS);
    },
    // Pana's data-changed signal: pull now, at most once per HINT_MS.
    hint() {
      const t = now();
      if (t - lastHint < HINT_MS || failures) return;
      lastHint = t;
      if (!store.hasPending()) schedule(0);
    },
    // The selection changed: tell the others soon, through the next call.
    presenceChanged() {
      if (!failures) schedule(store.hasPending() ? BATCH_MS : 0);
    },
    // After a reload: carry on from the version the pages were read at.
    resume(v) {
      version = v;
      paused = false;
      schedule(0);
    },
    // The board is closing: send everything unsent now, in as many calls as it
    // takes, without waiting. Every change is safe to repeat.
    flush() {
      if (stopped) return;
      while (store.hasPending()) {
        const batch = store.takeBatch(MAX_CHANGES, BATCH_BYTES, sizeOf);
        if (!batch.length) break;
        api.sync(boardId, version, JSON.stringify(batch), { holding: [], via: '', note: '' }).catch(() => {});
      }
    },
    get version() { return version; },
    get status() { return status; },
    get inFlight() { return inFlight; },
    _tick: tick,
  };
}
