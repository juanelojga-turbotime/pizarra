// Address handling for the start screen and board links (whiteboard-frontend.md,
// section 4). No DOM: tests import it under node.

// The address for a board (or the list, with id null), keeping every other
// parameter (theme, and as= for the dev server) as it was.
export function boardSearch(search, id) {
  const q = new URLSearchParams(search);
  if (id) q.set('board', id);
  else q.delete('board');
  const s = q.toString();
  return s ? `?${s}` : '?';
}

// Which screen to show first. The ?board= value is untrusted: it is only used if
// it names a board in the caller's own list. `boards` is null when the list did
// not load: then ?board= is kept for a retry, and nothing is said about it.
export function pickStart(params, boards) {
  if (params.probe === '1') return { screen: 'probe' };
  if (boards === null) return { screen: 'failed' };
  if (!params.board) return { screen: 'list' };
  if ((boards || []).some((b) => b.id === params.board)) return { screen: 'board', board: params.board };
  return { screen: 'list', notice: 'list.notAvailable' };
}
