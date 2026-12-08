// The editor glow (FigJam's multiplayer highlight): what another person, or a
// Pana, is working on glows in their colour with their name in a pill above it.
// One editor, one highlight: a new change from an editor clears what that
// editor touched before, so only their latest element glows. Elements changed
// together (one reply from one editor: a multi-select move, a batch) glow
// together.

// The key of an editor: the person, and apart from them their Pana.
export const editorKey = (p) => `${p.caller}|${p.via === 'pana' ? 'pana' : ''}`;

// glow: Map id -> {start, person, ghost?}. changes: the reply's changes,
// already filtered to others' (and my Pana's). who(c) -> person. A deleted
// change becomes a ghost: ghostOf(c) answers the element's last geometry, kept
// here so the viewer still sees, for GHOST_MS, what was removed and by whom.
// Answers glow.
export function applyGlow(glow, changes, who, start, ghostOf = () => null) {
  const batches = new Map();
  for (const c of changes) {
    const person = who(c);
    const k = editorKey(person);
    if (!batches.has(k)) batches.set(k, { person, ids: [] });
    batches.get(k).ids.push(c.id);
    if (c.deleted) {
      const el = ghostOf(c);
      if (el) batches.get(k).ghosts = { ...(batches.get(k).ghosts || {}), [c.id]: el };
    }
  }
  for (const [k, { person, ids, ghosts = {} }] of batches) {
    // A ghost still fading keeps going: removing the next card must not
    // cut short the one before it.
    for (const [id, g] of glow) if (editorKey(g.person) === k && !g.ghost) glow.delete(id);
    for (const id of ids) {
      if (ghosts[id]) glow.set(id, { start, person, ghost: ghosts[id] });
      else if (!changes.find((c) => c.id === id && c.deleted)) glow.set(id, { start, person });
    }
  }
  return glow;
}

// How long an entry lasts, and how opaque it is at `now` (0..1). A live
// element's shadow holds, then fades in its last second; a ghost holds half
// its time, then fades out with its element. Reduced motion: no fade, it is
// shown whole and then goes.
export function glowAlpha(g, now, { glowMs, ghostMs, reduced = false }) {
  const life = g.ghost ? ghostMs : glowMs;
  const left = life - (now - g.start);
  if (left <= 0) return 0;
  if (reduced) return 1;
  const fade = g.ghost ? life / 2 : 1000;
  return Math.min(1, left / fade);
}
