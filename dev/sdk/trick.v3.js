// A small stand-in for Pana's trick SDK (/sdk/trick.v3.js), for dev/server.py only.
// Same surface as the real one: Trick({ id }) -> { id, query, sendEvent, notify }.
// A non-2xx answer throws an Error with .status; a handler's {"ok": false} does not.
// It never ships: the real SDK is served by Pana and must never be copied into the trick.

const AS = new URLSearchParams(location.search).get('as') || 'host';

async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Dev-As': AS },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return JSON.parse(text);
}

// The server tells open pages after each successful event; repost it the way the
// Pana app does, as a message into the frame.
try {
  const source = new EventSource('/_dev/events');
  source.addEventListener('data-changed', (e) => {
    window.postMessage({ type: 'mano-trick-data-changed', trick_id: e.data }, '*');
  });
  // Close it when the page goes away. A page kept in the back/forward cache would
  // otherwise hold one of the browser's six connections to the dev server, and
  // after a few page loads every call would wait.
  window.addEventListener('pagehide', () => source.close());
} catch { /* no EventSource: the poll still works */ }

export function Trick({ id }) {
  const base = `/tricks/${encodeURIComponent(id)}/_api`;
  return {
    id,
    query(name, params = {}) {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) q.set(k, String(v));
      return request('GET', `${base}/queries/${encodeURIComponent(name)}?${q}`);
    },
    sendEvent(name, payload = {}) {
      return request('POST', `${base}/events/${encodeURIComponent(name)}`, payload);
    },
    async notify(msg, opts = {}) {
      console.info('[dev] notify', msg, opts);
      return { ok: true };
    },
  };
}
