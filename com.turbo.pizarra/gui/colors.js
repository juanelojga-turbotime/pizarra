// People colours (backend core/presence.py, PALETTE). Ten hues far apart, each
// dark enough for white text (>= 4.5:1). A person's Pana uses a light tint of
// its owner's colour, with a dashed edge, and the owner's colour for its text.
export const PEOPLE = {
  indigo: '#3949AB', red: '#C62828', green: '#2E7D32', orange: '#B45309', purple: '#7B1FA2',
  teal: '#00796B', magenta: '#AD1457', blue: '#1565C0', olive: '#5B6E00', cyan: '#00838F',
};
export const PEOPLE_NAMES = Object.keys(PEOPLE);

function mix(hex, t, to = 255) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (to - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// {solid, light, ink, pana}: what to draw a person (or their Pana) with.
export function personColor(name, via = '') {
  const solid = PEOPLE[name] || PEOPLE.blue;
  const pana = via === 'pana';
  return { solid, light: mix(solid, 0.78), fill: pana ? mix(solid, 0.78) : solid, ink: pana ? mix(solid, 0.4, 0) : '#FFFFFF', pana };
}

// A person's own colour before the board's collision shift (same hash as the host).
export function baseColor(key) {
  let h = 2166136261;
  for (const b of new TextEncoder().encode(String(key || ''))) h = Math.imul(h ^ b, 16777619) >>> 0;
  return PEOPLE_NAMES[h % PEOPLE_NAMES.length];
}
