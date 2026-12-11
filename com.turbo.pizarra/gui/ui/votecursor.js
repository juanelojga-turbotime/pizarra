// Voting mode's pointer as CSS (whiteboard-frontend.md, section 10, "Voting";
// #169): a filled heart in my people colour over what I can vote on, an outlined
// heart with a minus over one of my hearts ("take back"), the normal arrow
// everywhere else. votemode.js (voteCursor) picks which; this file draws it.
// No DOM: a CSS cursor value is a string.
import { PEOPLE } from '../colors.js';

const HEART = 'M12 21C11 20 3 14.5 3 8.6 3 5.5 5.4 3.3 8.2 3.3c1.6 0 3 .8 3.8 2 .8-1.2 2.2-2 3.8-2 2.8 0 5.2 2.2 5.2 5.3C21 14.5 13 20 12 21Z';

const url = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12`;

// kind: 'heart' | 'take-back' | 'default'; tint: my people colour's name.
export function heartCursor(kind, tint) {
  const color = PEOPLE[tint] || '#E5484D';
  if (kind === 'heart') {
    return `${url(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="${HEART}" fill="${color}" stroke="#FFFFFF" stroke-width="1.5" stroke-linejoin="round"/></svg>`)}, pointer`;
  }
  if (kind === 'take-back') {
    return `${url(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="${HEART}" fill="#FFFFFF" stroke="${color}" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 11.5h7" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/></svg>`)}, pointer`;
  }
  return 'default';
}
