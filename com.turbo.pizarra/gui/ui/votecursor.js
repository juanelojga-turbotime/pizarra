// Voting mode's pointer as CSS (whiteboard-frontend.md, section 10, "Voting";
// #169, #213): over what I can vote on, the same sticker heart my votes are
// drawn with (draw/vote.js): my people colour, a white outline, a soft
// highlight and a shadow; over one of my hearts an outlined heart with a minus
// ("take back"); the normal arrow everywhere else. votemode.js (voteCursor)
// picks which; this file draws it. No DOM: a CSS cursor value is a string.
import { PEOPLE } from '../colors.js';

const HEART = 'M12 21C11 20 3 14.5 3 8.6 3 5.5 5.4 3.3 8.2 3.3c1.6 0 3 .8 3.8 2 .8-1.2 2.2-2 3.8-2 2.8 0 5.2 2.2 5.2 5.3C21 14.5 13 20 12 21Z';

// 32 px: the largest pointer every browser shows. The heart fills about 28 px
// of it, as near the 34 px of a heart on the board as a pointer allows.
const SIZE = 32;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="-1 -1 26 26">`
  + '<defs><filter id="s" x="-30%" y="-30%" width="160%" height="170%">'
  + '<feDropShadow dx="0" dy="1" stdDeviation="0.8" flood-color="#000" flood-opacity=".45"/>'
  + '<feDropShadow dx="0" dy="2.5" stdDeviation="1.6" flood-color="#000" flood-opacity=".22"/></filter>'
  + '<radialGradient id="g" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".6"/>'
  + '<stop offset=".4" stop-color="#FFFFFF" stop-opacity=".12"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient></defs>'
  + `<g filter="url(#s)">${body}</g></svg>`;

const url = (body) => `url("data:image/svg+xml,${encodeURIComponent(svg(body))}") ${SIZE / 2} ${SIZE / 2}`;

// kind: 'heart' | 'take-back' | 'default'; tint: my people colour's name.
export function heartCursor(kind, tint) {
  const color = PEOPLE[tint] || '#E5484D';
  if (kind === 'heart') {
    return `${url(`<path d="${HEART}" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="3.5" stroke-linejoin="round"/>`
      + `<path d="${HEART}" fill="${color}"/><path d="${HEART}" fill="url(#g)"/>`
      + '<path d="M6.2 8.6c.3-1.6 1.6-2.7 3.2-2.6" fill="none" stroke="#FFFFFF" stroke-width="1.3" stroke-linecap="round" opacity=".9"/>')}, pointer`;
  }
  if (kind === 'take-back') {
    return `${url(`<path d="${HEART}" fill="#FFFFFF" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`
      + `<path d="M8.5 11.5h7" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>`)}, pointer`;
  }
  return 'default';
}
