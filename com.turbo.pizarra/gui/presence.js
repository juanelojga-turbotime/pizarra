// Who holds what (whiteboard-backend.md, section 9; whiteboard-frontend.md, section 14).
// No DOM here. A reply carries the others' presence, each with `holding` as
// {element id: first-held time}, plus `me` and my own `holding`. Of two holders,
// the earlier time wins; on a tie, the lower caller id.

// Map of element id -> the person who holds it, for elements someone other than
// me holds (and wins).
export function heldByOthers(reply) {
  const best = new Map();
  const consider = (person, holding) => {
    for (const [id, since] of Object.entries(holding || {})) {
      const cur = best.get(id);
      if (!cur || since < cur.since || (since === cur.since && person.caller < cur.person.caller)) {
        best.set(id, { since, person });
      }
    }
  };
  const me = { caller: reply.me || '' };
  consider(me, reply.holding);
  for (const p of reply.presence || []) consider(p, p.holding);
  const out = new Map();
  for (const [id, { person }] of best) if (person !== me) out.set(id, person);
  return out;
}

// The colour the host gives a caller (core/presence.py, color_of), before a
// board's collision shift.
export { baseColor as tintOf } from './colors.js';
