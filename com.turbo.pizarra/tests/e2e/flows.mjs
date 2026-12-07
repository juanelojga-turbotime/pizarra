// Browser flows (pizarra-frontend.md, section 22, flows 1 and 10, plus members
// and roles), driven by agent-browser against dev/server.py:
//   1. the admin boots to an empty list, names themself in People, creates a board;
//   2. Mia, Ana and Ben open Pizarra once and type their names (first visit);
//   3. the admin marks Mia as a manager in the People list; Ben sees no "New board";
//   4. Mia creates "Retro", picks Ana (editor) and Ben (viewer) from the People list;
//   5. Ana sees it as editor (no Rename), Ben as viewer with "View only";
//   6. Eve, not a member, gets a Toast for a ?board= link;
//   7. Mia removes Ben; his link no longer opens the board;
//   8. the admin makes Ana a manager; Mia hands the board to Ana and becomes an editor;
//   9. a start whose list fails shows Retry, and Retry opens the linked board.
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

  // Click an element found by `js`, trying again while a panel re-renders.
  const clickWhen = (js) => until(`(() => { const el = ${js}; if (!el) return false; el.click(); return true; })()`);
  const rowWith = (text) => `[...document.querySelectorAll('dialog[open] .members-row')].find(r => r.textContent.includes(${JSON.stringify(text)}))`;
  async function firstVisit(email, name) {
    ab('open', `${base}?as=${email}`);
    await until(`${q('dialog[open] input')} && ${q('dialog[open] .pana-dialog__title, dialog[open] .pana-bottom-sheet__title')}.textContent === 'Your name'`);
    assert.equal(evalJs(`!!${q('dialog[open] [data-dialog-close], dialog[open] [data-sheet-close]')}`), false, 'the name cannot be skipped');
    fill('dialog[open] input', name);
    submit('dialog[open] form');
    await until(`!${q('dialog[open]')}`);
  }
  async function openMembers() {
    await until(`${q('.board-loading')}.hidden && ${q('.board-top__end button')}`);
    click('.board-top__end button');
    await until(q('dialog[open] .members-list'));
  }
  // Pick a person by name: the members panel shows and searches names only.
  async function addPerson(name, role) {
    fill('dialog[open] .members-pick input', name);
    if (role === 'Viewer') {
      // Open the role Selector and pick Viewer, trying again while its list renders.
      await until(`(() => { const c = ${q('dialog[open] .members-add .members-role [role=combobox]')};
        if (c.textContent.trim() === 'Viewer') return true;
        const o = ${byText('dialog[open] [role=option]', 'Viewer')};
        if (o) o.click(); else c.click();
        return false; })()`);
    }
    submit('dialog[open] .members-add');
    await until(rowWith(name));
  }

  // 1. Boot, empty list, the admin's name, create a board, open it. English strings.
  ab('open', `${base}?as=admin`);
  await until(`${q('.pana-empty-state')} && ${q('.pana-empty-state__title')}.textContent === 'No boards yet'`);
  click('.list-actions .pana-button--secondary');
  await until(q('dialog[open] .people-admin input'));
  fill('dialog[open] .people-admin input', 'Juan');
  submit('dialog[open] .people-admin');
  await toastSeen('Your name was saved.');
  click('dialog[open] [data-dialog-close]');
  await until(`!${q('dialog[open]')}`);
  click('.list-actions .pana-button--primary');
  await until(q('dialog[open] input'));
  fill('dialog[open] input', 'Sprint 14 retro');
  submit('dialog[open] form');
  await until(`${q('.board-menu')} && ${q('.board-name')}.textContent === 'Sprint 14 retro'`);
  await until(`${q('.board-loading')}.hidden`);
  assert.match(evalJs("new URLSearchParams(location.search).get('board')"), /^[A-Za-z0-9]{16}$/);
  assert.equal(evalJs(`${q('.board-zoom__value')}.textContent`), '100%');
  console.log('ok flow 1: boot, admin name, create a board, open it');

  // 2. First visits: each guest types the name others will see.
  await firstVisit('mia@example.com', 'Mia');
  await firstVisit('ana@example.com', 'Ana');
  await firstVisit('ben@example.com', 'Ben');
  assert.equal(evalJs(`!!${q('.list-actions .pana-button--primary')}`), false, 'no New board for a non-manager');
  console.log('ok flow 2: Mia, Ana and Ben name themselves on their first visit; no New board for Ben');

  // 3. The admin marks Mia as a manager.
  ab('open', `${base}?as=admin`);
  await until(q('.list-actions .pana-button--secondary'));
  click('.list-actions .pana-button--secondary');
  await until(rowWith('mia@example.com'));
  await until(`[...document.querySelectorAll('dialog[open] .members-row .pana-list__title')].map(e => e.textContent).join(',') === 'Ana,Ben,Mia'`, 5000);
  await clickWhen(`${rowWith('mia@example.com')}?.querySelector('[role=switch]')`);
  await toastSeen('Mia can now create boards.');
  console.log('ok flow 3: the admin makes Mia a manager');

  // 4. Mia creates a board and picks people from the People list.
  ab('open', `${base}?as=mia@example.com`);
  await until(q('.list-actions .pana-button--primary'));
  click('.list-actions .pana-button--primary');
  await until(q('dialog[open] input'));
  fill('dialog[open] input', 'Retro draft');
  submit('dialog[open] form');
  await until(`${q('.board-name')} && ${q('.board-name')}.textContent === 'Retro draft'`);
  const boardId = evalJs("new URLSearchParams(location.search).get('board')");
  await openMembers();
  assert.equal(evalJs(`[...document.querySelectorAll('dialog[open] .members-row .pana-badge')].map(e => e.textContent).join(',')`), 'Admin,Owner');
  await addPerson('Ana', 'Editor');
  await addPerson('Ben', 'Viewer');
  const rows = `[...document.querySelectorAll('dialog[open] .members-row')].map(r => r.querySelector('.pana-list__title').textContent + ':' + (r.querySelector('[role=combobox]')?.textContent.trim() || r.querySelector('.pana-badge').textContent)).join(',')`;
  try {
    await until(`${rows} === 'Juan:Admin,Mia (you):Owner,Ana:Editor,Ben:Viewer'`, 5000);
    assert.equal(evalJs(`document.querySelector('dialog[open]').textContent.includes('@')`), false,
      'the members panel shows no email');
  } catch (err) {
    console.log('members rows:', evalJs(rows), evalJs(`[...document.querySelectorAll('.pana-toast')].map(t => t.textContent).join('|')`));
    throw err;
  }
  click('dialog[open] [data-dialog-close]');
  await until(`!${q('dialog[open]')}`);
  click('.board-menu');
  await until(byText('[role=menuitem]', 'Rename'));
  evalJs(`${byText('[role=menuitem]', 'Rename')}.click(), true`);
  await until(q('dialog[open] input'));
  fill('dialog[open] input', 'Retro');
  submit('dialog[open] form');
  await until(`${q('.board-name')}.textContent === 'Retro'`);
  console.log('ok flow 4: Mia creates a board, adds Ana and Ben from the People list, renames it');

  // 5. Each person sees the board with their role.
  ab('open', `${base}?as=ana@example.com&theme=light`);
  assert.equal(await until(cardRole), 'Retro|Editor');
  assert.match(evalJs(`${q('.list-card__meta')}.textContent`), /^Hosted by Juan · edited /);
  click('.pana-card__target');
  await until(`${q('.board-menu')} && ${q('.board-loading')}.hidden`);
  assert.equal(evalJs('document.documentElement.dataset.theme'), 'light');
  click('.board-menu');
  await until(byText('[role=menuitem]', 'Members'));
  assert.equal(evalJs(`!!${byText('[role=menuitem]', 'Rename')}`), false, 'an editor cannot rename');
  ab('open', `${base}?as=ben@example.com`);
  assert.equal(await until(cardRole), 'Retro|Viewer');
  click('.pana-card__target');
  await until(`${q('.board-loading')}.hidden && ${q('.board-notices .pana-banner')}`);
  assert.match(evalJs(`${q('.board-notices')}.textContent`), /^View only/);
  await openMembers();
  assert.equal(evalJs(`!!${q('dialog[open] .members-add')}`), false, 'a viewer sees the list without controls');
  console.log('ok flow 5: Ana sees it as editor, Ben as viewer with "View only"');

  // 6. Someone not added.
  ab('open', `${base}?as=eve@example.com&board=${boardId}`);
  await until(q('dialog[open] input')); // Eve's first visit asks her name first
  await toastSeen('This board is not available to you.');
  console.log('ok flow 6: Eve gets a Toast for the link');

  // 7. Mia removes Ben; his link stops working.
  ab('open', `${base}?as=mia@example.com&board=${boardId}`);
  await openMembers();
  await clickWhen(`${rowWith('Ben')}?.querySelector('button[aria-label^="Remove"]')`);
  await toastSeen('Ben was removed.');
  ab('open', `${base}?as=ben@example.com&board=${boardId}`);
  await toastSeen('This board is not available to you.');
  console.log('ok flow 7: a removed member can no longer open the board');

  // 8. The admin makes Ana a manager; Mia hands the board to her.
  ab('open', `${base}?as=admin`);
  await until(q('.list-actions .pana-button--secondary'));
  click('.list-actions .pana-button--secondary');
  await until(rowWith('ana@example.com'));
  await clickWhen(`${rowWith('ana@example.com')}?.querySelector('[role=switch]')`);
  await toastSeen('Ana can now create boards.');
  ab('open', `${base}?as=mia@example.com&board=${boardId}`);
  await openMembers();
  await clickWhen(`${rowWith('Ana')}?.querySelector('button[aria-label^="More for"]')`);
  await until(byText('[role=menuitem]', 'Make owner'));
  evalJs(`${byText('[role=menuitem]', 'Make owner')}.click(), true`);
  await until(q('dialog.pana-dialog--alert[open] button[value=confirm]'));
  click('dialog.pana-dialog--alert[open] button[value=confirm]');
  await toastSeen('Ana is now the owner.');
  await until(`!${q('dialog[open]')} && ${q('.board-loading')}.hidden`);
  await openMembers();
  assert.equal(evalJs(`!!${q('dialog[open] .members-add')}`), false, 'the old owner lost the controls');
  assert.equal(evalJs(`${rowWith('Ana')}.querySelector('.pana-badge').textContent`), 'Owner');
  ab('open', `${base}?as=ana@example.com`);
  assert.equal(await until(cardRole), 'Retro|Owner');
  console.log('ok flow 8: the admin makes Ana a manager; Mia hands the board over and becomes an editor');

  // 9. The list does not load: an error with a Retry, the link kept; Retry,
  //    once the host answers again, opens the linked board.
  const listUrl = '**/_api/queries/list_boards*';
  ab('network', 'route', listUrl, '--abort');
  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(`${q('.pana-empty-state__actions button')} && ${q('.pana-empty-state__description')}.textContent === "Can't reach the host. Try again in a moment."`);
  assert.equal(evalJs("new URLSearchParams(location.search).get('board')"), boardId);
  assert.equal(evalJs(`[...document.querySelectorAll('.pana-toast')].some(t => t.textContent.includes('not available'))`), false, 'no not-available Toast');
  ab('network', 'unroute', listUrl);
  click('.pana-empty-state__actions button');
  await until(`${q('.board-loading')}.hidden && ${q('.board-menu')}`);
  console.log('ok flow 9: a failed start shows Retry, and Retry opens the linked board');
  console.log('flows: all passed');
} finally {
  try { ab('close'); } catch { /* already closed */ }
  server?.kill();
  rmSync(data, { recursive: true, force: true });
}
