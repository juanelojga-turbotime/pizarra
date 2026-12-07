// Browser flows of step 2 (pizarra-frontend.md, section 22, flow 1, plus members
// and roles), driven by agent-browser against dev/server.py:
//   1. the host boots to an empty list, creates a board and lands on it;
//   2. the host sets their name, adds Ana as editor and Ben as viewer, renames the board;
//   3. Ana and Ben each see the board in their list with their role; Ben gets
//      "View only" and no board menu;
//   4. Eve, not a member, gets an empty list and a Toast for a ?board= link;
//   5. after the host removes Ben, his ?board= link no longer opens it;
//   6. Ana makes herself a viewer and stays on the board, View only;
//   7. a start whose list fails shows Retry, and Retry opens the linked board.
//   node tests/e2e/flows.mjs
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const port = 8900 + Math.floor(Math.random() * 100);
const session = `pizarra-flows-${process.pid}`;

function ab(...args) {
  return execFileSync('agent-browser', ['--session', session, ...args], { encoding: 'utf8', timeout: 120000 }).trim();
}
function evalJs(js) {
  const out = ab('eval', js);
  try { return JSON.parse(out); } catch { return out.replace(/^"|"$/g, ''); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(js, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    let v = null;
    try {
      v = evalJs(`(() => { try { const v = (${js}); return v instanceof Node ? true : v; } catch { return null; } })()`);
    } catch { /* the page is still loading */ }
    if (v && v !== 'false' && v !== 'null') return v;
    await sleep(250);
  }
  throw new Error(`timed out waiting for: ${js}`);
}
const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
const click = (sel) => evalJs(`(${q(sel)}).click(), true`);
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.textContent.trim() === ${JSON.stringify(text)})`;
// Type into an input the way a person does: set the value and fire input.
const fill = (sel, value) => evalJs(`(() => { const i = ${q(sel)}; i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const submit = (sel) => evalJs(`(${q(sel)}).requestSubmit(), true`);
const toastSeen = (text) => until(`[...document.querySelectorAll('.pana-toast')].some(t => t.textContent.includes(${JSON.stringify(text)}))`);
const cardRole = `[...document.querySelectorAll('.list-card')].map(c => c.querySelector('.list-card__title').textContent + '|' + c.querySelector('.pana-badge').textContent).join(',')`;

let server;
const data = mkdtempSync(path.join(tmpdir(), 'pizarra-flows-'));
try {
  server = spawn('python3', [path.join(repo, 'dev/server.py'), '--port', String(port), '--data', data], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (b) => { if (String(b).includes('dev server')) resolve(); });
    server.on('exit', (code) => reject(new Error(`dev server exited ${code}`)));
  });
  const base = `http://127.0.0.1:${port}/tricks/com.turbo.pizarra/`;

  // 1. Boot, empty list, create a board, open it. English strings: the browser runs in English.
  ab('open', `${base}?as=host`);
  await until(`${q('.pana-empty-state')} && ${q('.pana-empty-state__title')}.textContent === 'No boards yet'`);
  click('.list-header .pana-button--primary');
  await until(q('dialog[open] input'));
  fill('dialog[open] input', 'Sprint 14 retro');
  submit('dialog[open] form');
  await until(`${q('.board-menu')} && ${q('.board-name')}.textContent === 'Sprint 14 retro'`);
  await until(`${q('.board-loading')}.hidden`);
  const boardId = evalJs("new URLSearchParams(location.search).get('board')");
  assert.match(boardId, /^[A-Za-z0-9]{16}$/);
  assert.equal(evalJs(`${q('.board-zoom__value')}.textContent`), '100%');
  console.log('ok flow 1: boot, empty list, create a board, open it');

  // 2. Members: host name, Ana as editor, Ben as viewer. Then rename.
  click('.board-top__end button');
  await until(q('dialog[open] .members-add'));
  fill('dialog[open] .members-hostname input', 'Juan');
  submit('dialog[open] .members-hostname');
  await toastSeen('Your name was saved.');
  fill('dialog[open] .members-add input[type=email]', 'Ana@Example.com');
  fill('dialog[open] .members-add input[type=text]', 'Ana');
  submit('dialog[open] .members-add');
  await toastSeen('Ana was added.');
  await until(`[...document.querySelectorAll('dialog[open] .members-row')].length === 2`);
  fill('dialog[open] .members-add input[type=email]', 'ben@example.com');
  fill('dialog[open] .members-add input[type=text]', 'Ben');
  click('dialog[open] .members-add [role=combobox]');
  await until(`${byText('dialog[open] [role=option]', 'Viewer')}`);
  evalJs(`${byText('dialog[open] [role=option]', 'Viewer')}.click(), true`);
  await until(`${q('dialog[open] .members-add [role=combobox]')}.textContent.trim() === 'Viewer'`);
  submit('dialog[open] .members-add');
  await toastSeen('Ben was added.');
  const rows = await until(`(() => { const r = [...document.querySelectorAll('dialog[open] .members-row')].map(r => r.querySelector('.pana-list__title').textContent + ':' + (r.querySelector('[role=combobox]')?.textContent.trim() || 'host')); return r.length === 3 && r.join(','); })()`);
  assert.equal(rows, 'Juan (you):host,Ana:Editor,Ben:Viewer');
  click('dialog[open] [data-dialog-close]');
  await until(`!${q('dialog[open]')}`);
  click('.board-menu');
  await until(byText('[role=menuitem]', 'Rename'));
  evalJs(`${byText('[role=menuitem]', 'Rename')}.click(), true`);
  await until(q('dialog[open] input'));
  fill('dialog[open] input', 'Retro');
  submit('dialog[open] form');
  await until(`${q('.board-name')}.textContent === 'Retro'`);
  console.log('ok flow 2: host name, Ana editor, Ben viewer, rename');

  // 3. Each person sees the board with their role.
  ab('open', `${base}?as=ana@example.com&theme=light`);
  assert.equal(await until(cardRole), 'Retro|Editor');
  assert.match(evalJs(`${q('.list-card__meta')}.textContent`), /^Hosted by Juan · edited /);
  click('.pana-card__target');
  await until(`${q('.board-menu')} && ${q('.board-loading')}.hidden`);
  assert.equal(evalJs('document.documentElement.dataset.theme'), 'light');
  ab('open', `${base}?as=ben@example.com`);
  assert.equal(await until(cardRole), 'Retro|Viewer');
  click('.pana-card__target');
  await until(`${q('.board-loading')}.hidden && ${q('.board-notices .pana-banner')}`);
  assert.equal(evalJs(`!!${q('.board-menu')} || !!${q('.board-top__end button')}`), false, 'no board menu for a viewer');
  assert.match(evalJs(`${q('.board-notices')}.textContent`), /^View only/);
  console.log('ok flow 3: Ana sees it as editor, Ben as viewer with "View only"');

  // 4. Someone not added.
  ab('open', `${base}?as=eve@example.com&board=${boardId}`);
  await toastSeen('This board is not available to you.');
  await until(q('.pana-empty-state'));
  assert.equal(evalJs("new URLSearchParams(location.search).get('board')"), null);
  console.log('ok flow 4: Eve gets an empty list and a Toast for the link');

  // 5. The host removes Ben; his link stops working.
  ab('open', `${base}?as=host&board=${boardId}`);
  await until(`${q('.board-loading')}.hidden && ${q('.board-top__end button')}`);
  click('.board-top__end button');
  await until(`[...document.querySelectorAll('dialog[open] .members-row')].length === 3`);
  evalJs(`[...document.querySelectorAll('dialog[open] .members-row')].find(r => r.textContent.includes('ben@example.com')).querySelector('button[aria-label^="Remove"]').click(), true`);
  await toastSeen('Ben was removed.');
  ab('open', `${base}?as=ben@example.com&board=${boardId}`);
  await toastSeen('This board is not available to you.');
  console.log('ok flow 5: a removed member can no longer open the board');

  // 6. Ana makes herself a viewer: she stays on the board, View only, with her
  //    zoom kept and no error Toast.
  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(`${q('.board-loading')}.hidden && ${q('.board-top__end button')}`);
  click('.board-zoom button:nth-child(3)');
  await until(`${q('.board-zoom__value')}.textContent === '125%'`);
  click('.board-top__end button');
  await until(`[...document.querySelectorAll('dialog[open] .members-row')].length === 2`);
  evalJs(`[...document.querySelectorAll('dialog[open] .members-row')].find(r => r.textContent.includes('Ana (you)')).querySelector('[role=combobox]').click(), true`);
  await until(`${byText('dialog[open] [role=option]', 'Viewer')}`);
  evalJs(`${byText('dialog[open] [role=option]', 'Viewer')}.click(), true`);
  await toastSeen('Ana is now a viewer.');
  await until(`!${q('dialog[open]')} && ${q('.board-loading')}.hidden && ${q('.board-notices .pana-banner')}`);
  assert.equal(evalJs("new URLSearchParams(location.search).get('board')"), boardId);
  assert.equal(evalJs(`!!${q('.board-menu')} || !!${q('.board-top__end button')}`), false, 'no board menu once a viewer');
  assert.equal(evalJs(`${q('.board-zoom__value')}.textContent`), '125%');
  assert.equal(evalJs(`[...document.querySelectorAll('.pana-toast')].some(t => t.textContent.includes("not change it"))`), false, 'no error Toast');
  console.log('ok flow 6: an editor who makes themselves a viewer stays on the board, View only');

  // 7. The list does not load: an error with a Retry, the link kept; Retry,
  //    once the host answers again, opens the linked board.
  const listUrl = '**/_api/queries/list_boards*';
  ab('network', 'route', listUrl, '--abort');
  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(`${q('.pana-empty-state__actions button')} && ${q('.pana-empty-state__description')}.textContent === "Can't reach the host. Try again in a moment."`);
  assert.equal(evalJs("new URLSearchParams(location.search).get('board')"), boardId);
  assert.equal(evalJs(`[...document.querySelectorAll('.pana-toast')].some(t => t.textContent.includes('not available'))`), false, 'no not-available Toast');
  ab('network', 'unroute', listUrl);
  click('.pana-empty-state__actions button');
  await until(`${q('.board-loading')}.hidden && ${q('.board-notices .pana-banner')}`);
  console.log('ok flow 7: a failed start shows Retry, and Retry opens the linked board');
  console.log('flows: all passed');
} finally {
  try { ab('close'); } catch { /* already closed */ }
  server?.kill();
  rmSync(data, { recursive: true, force: true });
}
