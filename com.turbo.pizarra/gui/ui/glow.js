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
  if (now < g.start) return 0; // a staggered reveal that has not come yet
  const left = life - (now - g.start);
  if (left <= 0) return 0;
  if (reduced) return 1;
  const fade = g.ghost ? life / 2 : 1000;
  return Math.min(1, left / fade);
}

// The staggered reveal: when a Pana creates several elements in one reply,
// they appear one by one, REVEAL_STEP_MS apart, each glowing with its name as
// it lands, so it reads like working side by side. Only a Pana's creations
// stagger: edits, deletions and every human change land at once (a bulk
// delete or clear is one gesture). Reduced motion: no stagger.
// changes: the reply's changes (already filtered to other editors');
// isNew(c): the element was not on this board before the reply.
// Answers [{id, at}] in reveal order, empty when nothing staggers.
export const REVEAL_STEP_MS = 320;
export function planReveal(changes, isNew, now, { step = REVEAL_STEP_MS, reduced = false } = {}) {
  if (reduced || step <= 0) return [];
  const born = changes.filter((c) => c.via === 'pana' && !c.deleted && isNew(c));
  const ids = [...new Set(born.map((c) => c.id))];
  if (ids.length < 2) return [];
  return ids.map((id, i) => ({ id, at: now + i * step }));
}

// One name per person: when several elements share a holder or editor (a
// multi-select move, a batch), their name pill shows once. items:
// [{person, box: {x, y, w, h}, alpha?}]. Answers [{person, box, anchor, alpha}]
// with one entry per editor, in first-seen order: box is the box round them
// all, anchor the box the name sits on, the topmost (then leftmost) of the
// elements that are visible(box), so the name stays next to an element on
// screen even when the elements are far apart.
const above = (a, b) => a.y < b.y || (a.y === b.y && a.x < b.x);
export function groupByPerson(items, visible = () => true) {
  const groups = new Map();
  for (const { person, box, alpha = 1 } of items) {
    const k = editorKey(person);
    const g = groups.get(k);
    const seen = visible(box);
    if (!g) { groups.set(k, { person, box: { ...box }, anchor: box, seen, alpha }); continue; }
    if ((seen && !g.seen) || (seen === g.seen && above(box, g.anchor))) { g.anchor = box; g.seen = seen; }
    const x = Math.min(g.box.x, box.x);
    const y = Math.min(g.box.y, box.y);
    g.box = { x, y, w: Math.max(g.box.x + g.box.w, box.x + box.w) - x, h: Math.max(g.box.y + g.box.h, box.y + box.h) - y };
    g.alpha = Math.max(g.alpha, alpha);
  }
  return [...groups.values()].map(({ seen, ...g }) => g);
}
