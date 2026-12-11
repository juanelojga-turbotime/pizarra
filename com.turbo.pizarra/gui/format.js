// Numbers and dates in the chosen language (whiteboard-frontend.md, section 18).
// No DOM: tests import it under node.

// "5 minutes ago", "yesterday", or a short date after a week.
export function ago(seconds, lang, nowMs = Date.now()) {
  const diff = Math.round(seconds - nowMs / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 7 * 86400) return rtf.format(Math.round(diff / 86400), 'day');
  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(new Date(seconds * 1000));
}

export function percent(zoom, lang) {
  return new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format(zoom);
}

// The person's initial for an Avatar: one letter, the same in every place
// (People rows, Who has access, Groups, board cards, Who is here; issue #184).
// Leading punctuation ("@camila", "(Juan)") is skipped.
export function initial(name) {
  const text = String(name || '').trim();
  const first = text.match(/[\p{L}\p{N}]/u)?.[0] || [...text][0] || '?';
  return first.toUpperCase();
}
