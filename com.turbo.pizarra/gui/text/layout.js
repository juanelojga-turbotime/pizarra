// Line breaking (pizarra-frontend.md, section 11, "Layout"). The same rules as
// the editor's CSS (white-space: pre-wrap; overflow-wrap: anywhere): break at
// spaces, keep explicit new lines, and break a word longer than the line
// anywhere. `measure(str)` answers a width; tests pass a stub. No DOM here.

export function breakLines(s, width, measure) {
  const lines = [];
  for (const para of String(s).split('\n')) {
    if (!para) { lines.push(''); continue; }
    let line = '';
    for (const token of para.match(/\s+|\S+/g)) {
      const next = line + token;
      if (measure(next) <= width || !line) {
        if (measure(next) <= width || /^\s+$/.test(token)) { line = next; continue; }
      } else if (/^\s+$/.test(token)) {
        line = next; // spaces at the end of a line hang over, as in the editor
        continue;
      }
      if (line) { lines.push(line.replace(/\s+$/, '')); line = ''; }
      // A word longer than the line breaks anywhere.
      let word = token;
      while (measure(word) > width && word.length > 1) {
        let cut = 1;
        while (cut < word.length && measure(word.slice(0, cut + 1)) <= width) cut++;
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      line = word;
    }
    lines.push(line.replace(/\s+$/, ''));
  }
  return lines;
}

// A cache of line breaks per element, dropped when its text, width or font changes.
export function makeLayoutCache(measureFor) {
  const cache = new Map();
  return {
    lines(id, s, width, font) {
      const hit = cache.get(id);
      if (hit && hit.s === s && hit.width === width && hit.font === font) return hit.lines;
      const lines = breakLines(s, width, measureFor(font));
      cache.set(id, { s, width, font, lines });
      return lines;
    },
    forget(id) { cache.delete(id); },
    clear() { cache.clear(); },
  };
}
