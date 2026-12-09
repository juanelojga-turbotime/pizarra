// Browser flow for the probe screen (whiteboard-plan.md, step 1), driven by agent-browser.
// Starts dev/server.py on a free port with its own data folder, then checks:
// host sees role owner and the health check; a guest sees their email and admin_only;
// the payload test finds the edge near 128 KiB; data-changed signals arrive.
//   node tests/e2e/probe.mjs        (from the repo or the trick folder)
// It needs dev/server.py, which fakes the caller with ?as=, so it runs off the host only.
// On the host, the probe is worked through by hand on the .beta install.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const port = 8800 + Math.floor(Math.random() * 100);
const session = `whiteboard-e2e-${process.pid}`;

function ab(...args) {
  return execFileSync('agent-browser', ['--session', session, ...args], { encoding: 'utf8', timeout: 120000 }).trim();
}
function evalJs(js) {
  const out = ab('eval', js);
  try { return JSON.parse(out); } catch { return out.replace(/^"|"$/g, ''); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(js, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = evalJs(js);
    if (v && v !== 'false' && v !== 'null') return v;
    await sleep(300);
  }
  throw new Error(`timed out waiting for: ${js}`);
}
const rowValue = (label) => `[...document.querySelectorAll('.pana-group__row')].find(r => r.firstChild.textContent === ${JSON.stringify(label)})?.querySelector('.pana-group__value')?.textContent.replace(/^…$/, '') || ''`;

let server;
const data = mkdtempSync(path.join(tmpdir(), 'whiteboard-e2e-'));
try {
  {
    server = spawn('python3', [path.join(repo, 'dev/server.py'), '--port', String(port), '--data', data], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (b) => { if (String(b).includes('dev server')) resolve(); });
      server.on('exit', (code) => reject(new Error(`dev server exited ${code}`)));
    });
  }
  const base = `http://127.0.0.1:${port}/tricks/com.turbo.pizarra/`;

  // Host
  // The labels below are the English strings: the browser runs with English first.
  ab('open', `${base}?probe=1&as=admin&theme=dark`);
  assert.equal(await until(rowValue('Role')), 'owner');
  assert.match(await until(rowValue('Health check (overview)')), /^OK, 0 boards/);
  assert.equal(evalJs('document.documentElement.dataset.theme'), 'dark');
  console.log('ok admin: platform role owner, overview answers, dark theme');

  // Payload edge and data-changed
  ab('find', 'role', 'button', 'click', '--name', 'Run the test');
  const edge = await until(`(${rowValue('Largest field that got through')}).match(/^\\d+ characters/) ? ${rowValue('Largest field that got through')} : ''`, 90000);
  const ok = Number(edge.match(/^(\d+)/)[1]);
  assert.ok(ok > 120 * 1024 && ok < 128 * 1024, `edge ${ok}`);
  assert.ok(Number(await until(rowValue('Data-changed signals'))) > 0, 'data-changed arrived');
  console.log(`ok payload: largest field ${ok} characters; data-changed signals arrive`);

  // Guest
  ab('open', `${base}?probe=1&as=ben@example.com&board=abc`);
  assert.equal(await until(rowValue('Role')), 'guest');
  assert.equal(await until(rowValue('Email')), 'ben@example.com');
  assert.match(await until(rowValue('Health check (overview)')), /^admin_only/);
  assert.equal(await until(rowValue('board parameter')), 'abc');
  console.log('ok guest: role guest, email shown, overview refused, board parameter read');
  console.log('e2e: all passed');
} finally {
  try { ab('close'); } catch { /* already closed */ }
  server?.kill();
  rmSync(data, { recursive: true, force: true });
}
