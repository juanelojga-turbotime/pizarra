// Browser flow for Groups 5/6 (issue #78; whiteboard-frontend.md, section 22,
// flow 11), driven by agent-browser against dev/server.py. It sets up its own
// Groups through the dev server's calls, then, as each person:
//   1. Ana, a member of Design only: "New board" with no Group picker, no
//      People; Ana creates "Ana's plan".
//   2. Mia, a manager of Design and a member of Ops: sees "Ana's plan" as
//      "Can manage" without being added; New board offers the Group, Mia picks
//      Ops; Mia's list then has a heading per Group; People shows.
//   3. Mia in the members panel of "Ana's plan": a fixed row "Can manage
//      (Design)" with no role Selector or remove; Mia has the controls, adds
//      Ben as a viewer, and "Make owner" is offered on his row.
//   4. Ben, in no Group: the board he was added to, no New board, no People,
//      no card menu.
//   5. The admin: every Group's boards under their headings.
//   6. Mia on a phone: the headings, and nothing that changes boards.
//   node tests/e2e/groups.mjs
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const port = 9000 + Math.floor(Math.random() * 100);
const session = `whiteboard-groups-${process.pid}`;

const ab = (...args) => execFileSync('agent-browser', ['--session', session, ...args], { encoding: 'utf8', timeout: 120000 }).trim();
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
    if (v && v !== 'false' && v !== 'null' && v !== 'undefined') return v;
    await sleep(250);
  }
  throw new Error(`timed out waiting for: ${js}`);
}
const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
const click = (sel) => evalJs(`(${q(sel)}).click(), true`);
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.textContent.trim() === ${JSON.stringify(text)})`;
const fill = (sel, value) => evalJs(`(() => { const i = ${q(sel)}; i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const submit = (sel) => evalJs(`(${q(sel)}).requestSubmit(), true`);
const newButton = q('.list-actions .pana-button--primary');
const peopleButton = `[...document.querySelectorAll('[role=menuitem]')].find(b => b.textContent.trim().startsWith('People'))`; // in the More menu
const listReady = `${q('.list-title')} && !${q('[aria-busy=true]')}`;
const headings = `[...document.querySelectorAll('.list-group__title')].map(h => h.firstChild.textContent).join(',')`;
const titles = `[...document.querySelectorAll('.list-card__title')].map(e => e.textContent).sort().join(',')`;
const card = (name) => `[...document.querySelectorAll('.list-card')].find(c => c.querySelector('.list-card__title').textContent === ${JSON.stringify(name)})`;
const rowWith = (text) => `[...document.querySelectorAll('dialog[open] .members-row')].find(r => r.querySelector('.pana-list__title').textContent === ${JSON.stringify(text)})`;
const boardReady = `${q('.board-loading')}.hidden && ${q('.board-name')}`;

let server;
const data = mkdtempSync(path.join(tmpdir(), 'whiteboard-groups-'));
try {
  server = spawn('python3', [path.join(repo, 'dev/server.py'), '--port', String(port), '--data', data], { stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (b) => { if (String(b).includes('dev server')) resolve(); });
    server.on('exit', (code) => reject(new Error(`dev server exited ${code}`)));
  });
  const base = `http://127.0.0.1:${port}/tricks/com.turbo.pizarra/`;

  // A call as someone, straight to the dev server, to set up Groups (the
  // Groups view itself is covered by tests/gui/groups.test.js).
  async function as(who, kind, name, body = {}) {
    const url = `${base}_api/${kind === 'event' ? 'events' : 'queries'}/${name}`;
    const res = kind === 'event'
      ? await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Dev-As': who }, body: JSON.stringify(body) })
      : await fetch(`${url}?${new URLSearchParams(body)}`, { headers: { 'X-Dev-As': who } });
    const reply = await res.json();
    assert.ok(reply.ok, `${name}: ${JSON.stringify(reply)}`);
    return reply;
  }
  for (const who of ['admin', 'mia@example.com', 'ana@example.com', 'ben@example.com']) await as(who, 'query', 'list_boards');
  await as('admin', 'event', 'set_admin_name', { display_name: 'Juan' });
  const people = (await as('admin', 'query', 'list_people')).people;
  const id = (email) => people.find((p) => p.email === email).id;
  const nameOf = (email) => people.find((p) => p.email === email).display_name;
  const [mia, ana, ben] = ['mia@example.com', 'ana@example.com', 'ben@example.com'].map(nameOf);
  const design = (await as('admin', 'event', 'create_group', { name: 'Design' })).group.id;
  const ops = (await as('admin', 'event', 'create_group', { name: 'Ops' })).group.id;
  await as('admin', 'event', 'add_group_person', { group_id: design, person_ids: JSON.stringify([id('mia@example.com'), id('ana@example.com')]) });
  await as('admin', 'event', 'add_group_person', { group_id: ops, person_ids: JSON.stringify([id('mia@example.com')]) });
  await as('admin', 'event', 'set_group_manager', { group_id: design, person_id: id('mia@example.com'), manager: true });
  await as('admin', 'event', 'create_board', { name: 'Kickoff', group_id: ops });

  // 1. Ana, a member of Design only.
  ab('open', `${base}?as=ana@example.com`);
  await until(`${listReady} && ${newButton}`);
  assert.equal(evalJs(`!!${peopleButton}`), false, 'a Group member has no People');
  click('.list-actions .pana-button--primary');
  await until(q('dialog[open] .panel-form input'));
  assert.equal(evalJs(`!!${q('dialog[open] .newboard-group')}`), false, 'one Group: no picker');
  fill('dialog[open] .panel-form input', "Ana's plan");
  submit('dialog[open] form');
  await until(`${boardReady} && ${q('.board-name')}.textContent === "Ana's plan"`);
  console.log('ok 1: a Group member creates a board with no Group picker, and has no People');

  // 2. Mia, a manager of Design and a member of Ops.
  ab('open', `${base}?as=mia@example.com`);
  await until(`${listReady} && ${card("Ana's plan")}`);
  assert.equal(evalJs(titles), "Ana's plan", 'not Kickoff: Mia is only a member of Ops');
  assert.equal(evalJs(`${card("Ana's plan")}.querySelector('.pana-badge').textContent`), 'Can manage');
  assert.equal(evalJs(headings), '', 'one Group among Mia\'s boards: no heading');
  assert.equal(evalJs(`!!${peopleButton}`), true, 'a Group manager has People');
  click('.list-actions .pana-button--primary');
  await until(q('dialog[open] .newboard-group [role=combobox]'));
  assert.equal(evalJs(`${q('dialog[open] .newboard-group [role=combobox]')}.textContent.trim()`), 'Design', 'the first Group by name');
  await until(`(() => { const c = ${q('dialog[open] .newboard-group [role=combobox]')};
    if (c.textContent.trim() === 'Ops') return true;
    const o = ${byText('[role=option]', 'Ops')};
    if (o) o.click(); else c.click();
    return false; })()`);
  fill('dialog[open] .panel-form input', 'Ops sync');
  submit('dialog[open] form');
  await until(`${boardReady} && ${q('.board-name')}.textContent === 'Ops sync'`);
  ab('open', `${base}?as=mia@example.com`);
  await until(`${listReady} && ${headings} === 'Design,Ops'`);
  assert.equal(evalJs(`${card('Ops sync')}.closest('.list-group').querySelector('.list-group__title').firstChild.textContent`), 'Ops');
  assert.equal(evalJs(`${card('Ops sync')}.querySelector('.pana-badge').textContent`), 'Owner');
  console.log('ok 2: a Group manager sees the Group\'s boards as "Can manage", picks the Group in New board, and gets a heading per Group');

  // 3. The members panel of Ana's board, as Mia.
  evalJs(`${card("Ana's plan")}.querySelector('.pana-card__target').click(), true`);
  await until(boardReady);
  click('.board-top__end button');
  await until(q('dialog[open] .members-list'));
  const me = `${mia} (you)`;
  await until(rowWith(me));
  assert.match(evalJs(`${rowWith(me)}.textContent`), /Can manage \(Design\)/);
  assert.equal(evalJs(`!!${rowWith(me)}.querySelector('[role=combobox], button[aria-label^="Remove"], button[aria-label^="More for"]')`), false,
    'a fixed row: no role Selector, no remove, no menu on one\'s own row');
  assert.equal(evalJs(`[...document.querySelectorAll('dialog[open] .members-row .pana-list__title')].map(e => e.textContent).join('|')`),
    ['Juan', me, ana].join('|'), 'the admin, the Group manager, then the owner');
  assert.equal(evalJs(`!!${q('dialog[open] .members-add')}`), true, 'a Group manager has the controls');
  fill('dialog[open] .members-pick input', ben);
  await until(`(() => { const c = ${q('dialog[open] .members-add .members-role [role=combobox]')};
    if (c.textContent.trim() === 'Viewer') return true;
    const o = ${byText('dialog[open] [role=option]', 'Viewer')};
    if (o) o.click(); else c.click();
    return false; })()`);
  submit('dialog[open] .members-add');
  await until(rowWith(ben));
  evalJs(`${rowWith(ben)}.querySelector('button[aria-label^="More for"]').click(), true`);
  await until(byText('[role=menuitem]', 'Make owner'));
  ab('press', 'Escape');
  console.log('ok 3: the members panel shows the Group manager as a fixed "Can manage (Design)" row; handover is offered on any member');

  // 4. Ben, in no Group.
  ab('open', `${base}?as=ben@example.com`);
  await until(`${listReady} && ${card("Ana's plan")}`);
  assert.equal(evalJs(`!!${newButton}`), false, 'no New board in no Group');
  assert.equal(evalJs(`!!${peopleButton}`), false, 'no People in no Group');
  assert.equal(evalJs(`!!${card("Ana's plan")}.querySelector('.list-more')`), false, 'a viewer has no card menu');
  assert.equal(evalJs(`${card("Ana's plan")}.querySelector('.pana-badge').textContent`), 'Viewer');
  console.log('ok 4: a person in no Group sees the board they were added to, and no New board or People');

  // 5. The admin.
  ab('open', `${base}?as=admin`);
  await until(`${listReady} && ${headings} === 'Design,Ops'`);
  assert.equal(evalJs(titles), "Ana's plan,Kickoff,Ops sync");
  console.log('ok 5: the admin sees every Group\'s boards under their headings');

  // 6. Mia on a phone: the headings stay, nothing that changes boards.
  ab('set', 'viewport', '390', '844');
  ab('open', `${base}?as=mia@example.com&phone=1`);
  await until(`${listReady} && ${headings} === 'Design,Ops'`);
  assert.equal(evalJs(`!!${newButton} || !!${peopleButton} || !!${q('.list-more')}`), false, 'the phone view is read-only');
  ab('set', 'viewport', '1280', '800');
  console.log('ok 6: on a phone the list keeps its headings and offers no changes');
  console.log('groups: all passed');
} finally {
  try { ab('close'); } catch { /* already closed */ }
  server?.kill();
  rmSync(data, { recursive: true, force: true });
}
