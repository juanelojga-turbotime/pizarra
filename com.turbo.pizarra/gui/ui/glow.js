// The editor glow (FigJam's multiplayer highlight): what another person, or a
// Pana, is working on glows in their colour with their name in a pill above it.
// One editor, one highlight: a new change from an editor clears what that
// editor touched before, so only their latest element glows. Elements changed
// together (one reply from one editor: a multi-select move, a batch) glow
// together.

// The key of an editor: the person, and apart from them their Pana.
export const editorKey = (p) => `${p.caller}|${p.via === 'pana' ? 'pana' : ''}`;

// glow: Map id -> {start, person}. changes: the reply's changes, already
// filtered to others' (and my Pana's). who(c) -> person. Answers glow.
export function applyGlow(glow, changes, who, start) {
  const batches = new Map();
  for (const c of changes) {
    const person = who(c);
    const k = editorKey(person);
    if (!batches.has(k)) batches.set(k, { person, ids: [] });
    batches.get(k).ids.push(c.id);
  }
  for (const [k, { person, ids }] of batches) {
    for (const [id, g] of glow) if (editorKey(g.person) === k) glow.delete(id);
    for (const id of ids) glow.set(id, { start, person });
  }
  return glow;
}
