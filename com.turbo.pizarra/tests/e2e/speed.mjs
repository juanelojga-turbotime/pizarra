// The smoothness gate of step 3 (pizarra-plan.md): a board with 500 elements
// opens in under 2 seconds, and 95% of frames take under 16 ms while panning and
// zooming with 1,000 elements.
//
//   node tests/e2e/speed.mjs                         # against dev/server.py, fresh data
//   node tests/e2e/speed.mjs --data DIR --url BASE   # against an installed trick
//
// It seeds two boards through the real scripts/run.sh (create_board, then sync in
// parts under the 100 KB field cap), opens each in agent-browser as the admin and
// reads two things the page records: the "pizarra:open" mark (from the start of
// the page load to tools on) and pizarraDebug.frames() (how long each drawn frame
// took). With --url, BASE is the trick's address in a browser already signed in
// as the admin, and DIR is that install's data folder. Never in CI.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const here = path.dirname(fileURLToPath(import.meta.url));
const trick = path.resolve(here, '../..');
const repo = path.resolve(trick, '..');
const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const session = `pizarra-speed-${process.pid}`;
const OPEN_RUNS = 3;

function ab(...a) {
  return execFileSync('agent-browser', ['--session', session, ...a], { encoding: 'utf8', timeout: 120000 }).trim();
}
function evalJs(js) {
  const out = ab('eval', js);
  try { return JSON.parse(out); } catch { return out.replace(/^"|"$/g, ''); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(js, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    let v = null;
    try { v = evalJs(`(() => { try { return (${js}); } catch { return null; } })()`); } catch { /* loading */ }
    if (v && v !== 'false' && v !== 'null' && v !== 'undefined') return v;
    await sleep(100);
  }
  throw new Error(`timed out waiting for: ${js}`);
}

// One call through run.sh, as Pana runs it, as the admin.
function call(data, name, kind, inputs) {
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TRICK_ID: 'com.turbo.pizarra',
    TRICK_APP_SUPPORT: data, TRICK_CALLER_ROLE: 'owner' };
  for (const [k, v] of Object.entries(inputs)) {
    if (kind === 'query') env[`TRICK_PARAM_${k.toUpperCase()}`] = v;
    else env[`TRICK_PAYLOAD_${k.toUpperCase()}`] = JSON.stringify(v);
  }
  env[kind === 'query' ? 'TRICK_QUERY' : 'TRICK_EVENT'] = name;
  const out = execFileSync('bash', [path.join(trick, 'scripts/run.sh')], { cwd: trick, env, encoding: 'utf8', maxBuffer: 8 << 20 });
  const reply = JSON.parse(out);
  if (!reply.ok) throw new Error(`${name}: ${reply.error} ${reply.detail || reply.message || ''}`);
  return reply;
}

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const newId = () => [...randomBytes(20)].map((b) => ID_CHARS[b % 62]).join('');
const COLORS = ['yellow', 'orange', 'pink', 'purple', 'blue', 'teal', 'green', 'cyan', 'red'];

// A board with `count` elements on a grid, with a few lines of text each: half
// stickies, the rest shapes and text boxes, some with bold, lists and links.
function seed(data, name, count) {
  const board = call(data, 'create_board', 'event', { name }).board.id;
  let version = 0;
  const cols = Math.ceil(Math.sqrt(count * 1.6));
  for (let start = 0; start < count; start += 200) {
    const changes = [];
    for (let i = start; i < Math.min(count, start + 200); i++) {
      const x = (i % cols) * 240;
      const y = Math.floor(i / cols) * 240;
      const s = `Item ${i + 1}: an idea for the board,\nlong enough to wrap on three or four lines.`;
      const marks = i % 3 ? [] : [{ bold: [0, 4] }, { link: [9, 13], href: 'https://example.com' }, { line: 1, list: 'bullet', level: 2 }];
      const kind = ['sticky', 'sticky', 'rect', 'ellipse', 'diamond', 'text'][i % 6];
      const el = { id: newId(), type: kind, x, y, w: 200, h: 200, z: 'a0', locked: false, text: { s, marks } };
      if (kind === 'sticky') Object.assign(el, { color: COLORS[i % COLORS.length], wide: false, show_author: true });
      else if (kind === 'text') Object.assign(el, { size: 'medium', fixed_width: true });
      else Object.assign(el, { fill: COLORS[i % COLORS.length] });
      changes.push({ op: 'create', el });
    }
    const reply = call(data, 'sync', 'event', { board_id: board, since_version: version,
      changes: JSON.stringify(changes), presence: '' });
    if (reply.refused.length) throw new Error(`seeding refused ${reply.refused.length} changes: ${JSON.stringify(reply.refused.slice(0, 3))}`);
    version = reply.version;
  }
  return board;
}

const pct = (v, p) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.round((p / 100) * (s.length - 1)))]; };
const ready = `window.pizarraDebug && document.querySelector('.board-loading').hidden && performance.getEntriesByName('pizarra:open').length > 0`;

async function openTime(base, board) {
  ab('open', 'about:blank'); // so the wait below never sees the last page
  ab('open', `${base}?board=${board}`);
  return until(`(${ready}) && performance.getEntriesByName('pizarra:open')[0].startTime`);
}

// From the whole board in view: zoom in to about 0.35 (text drawn, many stickies
// in view), pan, zoom in to about 1, pan, zoom out. One wheel event per frame, as
// a trackpad sends them. Answers the frame times drawn meanwhile and the zooms.
const panZoom = `(async () => {
  const o = document.querySelector('.board-overlay'); const r = o.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const frame = () => new Promise((res) => requestAnimationFrame(res));
  const before = pizarraDebug.frames().length;
  const wheel = (dx, dy, ctrl) => o.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: cx, clientY: cy, deltaX: dx, deltaY: dy, ctrlKey: ctrl }));
  const zoomTo = (target, n) => { const dy = -Math.log(target / pizarraDebug.camera().zoom) / 0.01 / n; for (let i = 0; i < n; i++) steps.push([0, dy, true]); };
  const pan = (n) => { for (let i = 0; i < n; i++) steps.push([i < n / 2 ? 14 : -14, i < n / 2 ? 7 : -7, false]); };
  const steps = []; const zooms = [];
  const run = async () => {
    for (const [dx, dy, ctrl] of steps.splice(0)) {
      wheel(dx, dy, ctrl); await frame();
      const now = performance.now(); gaps.push(now - last); last = now;
      zooms.push(pizarraDebug.camera().zoom);
    }
  };
  const gaps = []; let last = performance.now();
  zoomTo(0.35, 40); await run(); pan(160); await run();
  zoomTo(1, 40); await run(); pan(160); await run();
  zoomTo(0.1, 60); await run();
  await frame();
  const all = pizarraDebug.frames();
  const drawn = all.length - before;
  return { draw: all.slice(-drawn), gaps, drawn, minZoom: Math.min(...zooms), maxZoom: Math.max(...zooms) };
})()`;

let server = null;
let tmp = null;
try {
  let base = arg('--url');
  let data = arg('--data');
  if (!base) {
    tmp = mkdtempSync(path.join(tmpdir(), 'pizarra-speed-'));
    data = tmp;
    execFileSync('bash', ['install.sh'], { cwd: trick, env: { PATH: process.env.PATH, HOME: process.env.HOME, TRICK_APP_SUPPORT: data } });
    const port = 9000 + Math.floor(Math.random() * 100);
    server = spawn('python3', [path.join(repo, 'dev/server.py'), '--port', String(port), '--data', data], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (b) => { if (String(b).includes('dev server')) resolve(); });
      server.on('exit', (code) => reject(new Error(`dev server exited ${code}`)));
    });
    base = `http://127.0.0.1:${port}/tricks/com.turbo.pizarra/`;
    call(data, 'set_admin_name', 'event', { display_name: 'Speed' });
  } else if (!data) {
    throw new Error('--url needs --data, the data folder of that install');
  }

  const b500 = seed(data, 'Speed test 500', 500);
  const b1000 = seed(data, 'Speed test 1000', 1000);
  console.log(`seeded: ${b500} (500 elements), ${b1000} (1000 elements)`);
  ab('set', 'viewport', '1440', '900');

  const opens = [];
  for (let i = 0; i < OPEN_RUNS; i++) opens.push(await openTime(base, b500));
  const openMed = pct(opens, 50);
  const openOk = Math.max(...opens) < 2000;
  console.log(`open 500: ${opens.map((t) => Math.round(t)).join(', ')} ms; median ${Math.round(openMed)} ms (gate: under 2000 ms) ${openOk ? 'ok' : 'FAIL'}`);
  assertCount(500);

  const open1000 = await openTime(base, b1000);
  assertCount(1000);
  console.log(`open 1000: ${Math.round(open1000)} ms`);
  await sleep(500);
  const { draw, gaps, drawn, minZoom, maxZoom } = evalJs(panZoom);
  const under = draw.filter((t) => t < 16).length / Math.max(1, draw.length);
  const frameOk = draw.length > 0 && under >= 0.95;
  console.log(`frames 1000: zoom ${minZoom.toFixed(2)} to ${maxZoom.toFixed(2)}; ${drawn} drawn; draw median ${pct(draw, 50).toFixed(1)} ms, p95 ${pct(draw, 95).toFixed(1)} ms, max ${Math.max(...draw).toFixed(1)} ms; ${(under * 100).toFixed(1)}% under 16 ms (gate: 95%) ${frameOk ? 'ok' : 'FAIL'}`);
  console.log(`frame gaps (requestAnimationFrame to the next): median ${pct(gaps, 50).toFixed(1)} ms, p95 ${pct(gaps, 95).toFixed(1)} ms`);
  console.log(`smoothness gate: ${openOk && frameOk ? 'passed' : 'FAILED'}`);
  process.exitCode = openOk && frameOk ? 0 : 1;
} finally {
  try { ab('close'); } catch { /* already closed */ }
  if (server) server.kill();
  if (tmp) rmSync(tmp, { recursive: true, force: true });
}

function assertCount(n) {
  const got = evalJs('pizarraDebug.elements().length');
  if (got !== n) {
    const ids = evalJs('JSON.stringify(pizarraDebug.elements().map(e => e.id))');
    throw new Error(`the board shows ${got} elements, not ${n}; unique ids ${new Set(JSON.parse(ids)).size}; first ${JSON.parse(ids).slice(0, 3)}`);
  }
}
