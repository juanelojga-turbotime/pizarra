// Browser flow for people, access and Groups as redesigned in step 17 (issue
// #180, Testing Decisions item 4), driven by agent-browser against
// dev/server.py on its own port and data folder. As each person:
//   1. The Host: People in the More menu; Groups -> "New Group" Design, adds
//      Ana and Ben from "Add people"; back in People, "Make Admin" on Cy.
//   2. Ana, a Collaborator: New board with "No group" picked by default; then
//      in "Who has access" she puts the board in Design, which always gets
//      "can edit" (no Group's Role picker).
//   3. Ben, in Design with no row of his own: the board under "Shared with me"
//      with an Editor Badge; on the board, no view-only banner and undo; a
//      read-only "Who has access" ("Group: Design · can edit"). In English,
//      Spanish and Portuguese (set_language, as a Pana sets it).
//   4. Ana gives Ben a row of his own, "can view"; his row beats the Group's
//      "can edit", and Ben now only views.
//   5. Cy, an Admin: the board without being added, under "All" but not
//      "Shared with me", no Badge, no People in the More menu (three
//      languages), and an editable "Who has access".
//   6. Dana, with no access: no board.
//   7. Ben on a phone: the board read-only, nothing that changes boards.
//   node tests/e2e/groups.mjs
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { TABLES } from '../../gui/i18n.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const port = 9000 + Math.floor(Math.random() * 100);
const session = `whiteboard-groups-${process.pid}`;
const LANGS = ['en', 'es', 'pt'];
const T = (lang, key, vars = {}) => TABLES[lang][key].replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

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
const clickJs = (js) => evalJs(`(${js}).click(), true`);
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.textContent.trim() === ${JSON.stringify(text)})`;
const fill = (sel, value) => evalJs(`(() => { const i = ${q(sel)}; i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const submit = (sel) => evalJs(`(${q(sel)}).requestSubmit(), true`);
// Pick a filter in the board list Dropdown.
const pick = (combo, label) => until(`(() => { const c = ${combo};
  if (c.textContent.trim() === ${JSON.stringify(label)}) return true;
  const o = [...document.querySelectorAll('[role=menuitemradio]')].find(e => e.textContent.trim() === ${JSON.stringify(label)} && e.checkVisibility());
  if (o) o.click(); else c.click();
  return false; })()`);
const newButton = q('.list-actions .pana-button--primary');
const moreItems = `[...document.getElementById(document.querySelector('.list-actions .list-more').getAttribute('aria-controls')).querySelectorAll('[role=menuitem]')].map(b => b.textContent.trim())`; // the header's More menu
const menuItem = (text) => byText('[role=menuitem]', text);
const listReady = `${q('.list-title')} && !${q('[aria-busy=true]')}`;
const titles = `[...document.querySelectorAll('.list-card__title')].map(e => e.textContent).sort().join(',')`;
const card = (name) => `[...document.querySelectorAll('.list-card')].find(c => c.querySelector('.list-card__title').textContent === ${JSON.stringify(name)})`;
const badgeOf = (name) => `(${card(name)}.querySelector('.list-card__foot .pana-badge')?.textContent ?? '')`;
const filterCombo = q('#list-filter');
const rowWith = (text) => `[...document.querySelectorAll('dialog[open] .members-row')].find(r => r.querySelector('.pana-list__title')?.textContent === ${JSON.stringify(text)})`;
const boardReady = `${q('.board-loading')}.hidden && ${q('.board-name')}`;
const membersButton = (lang = 'en') => byText('.board-top__end button', T(lang, 'board.members'));
const undoHidden = `${q('.board-tools .board-undo')}?.hidden`;

let server;
const data = mkdtempSync(path.join(tmpdir(), 'whiteboard-groups-'));
try {
  server = spawn('python3', [path.join(repo, 'dev/server.py'), '--port', String(port), '--data', data], { stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (b) => { if (String(b).includes('dev server')) resolve(); });
    server.on('exit', (code) => reject(new Error(`dev server exited ${code}`)));
  });
  const base = `http://127.0.0.1:${port}/tricks/com.turbo.pizarra/`;

  // A call as someone, straight to the dev server: first visits, the
  // language a Pana sets, and checks of what each person reaches.
  async function as(who, kind, name, body = {}, { ok = true } = {}) {
    const url = `${base}_api/${kind === 'event' ? 'events' : 'queries'}/${name}`;
    const res = kind === 'event'
      ? await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Dev-As': who }, body: JSON.stringify(body) })
      : await fetch(`${url}?${new URLSearchParams(body)}`, { headers: { 'X-Dev-As': who } });
    const reply = await res.json();
    if (ok) assert.ok(reply.ok, `${name}: ${JSON.stringify(reply)}`);
    return reply;
  }
  // Opens Whiteboard as `who`. The language get_language gave last is kept in
  // localStorage for the whole origin, so it is dropped first: each person
  // opens in their own language.
  let opened = false;
  function openAs(who, extra = '') {
    if (opened) evalJs(`localStorage.removeItem('whiteboard.lang.v1'), true`);
    ab('open', `${base}?as=${who}${extra}`);
    opened = true;
  }
  const ANA = 'ana@example.com', BEN = 'ben@example.com', CY = 'cy@example.com', DANA = 'dana@example.com';
  for (const who of ['admin', ANA, BEN, CY]) await as(who, 'query', 'list_boards');
  await as('admin', 'event', 'set_admin_name', { display_name: 'Juan' });
  const people = (await as('admin', 'query', 'list_people')).people;
  const nameOf = (email) => people.find((p) => p.email === email).display_name;
  const [ana, ben, cy] = [ANA, BEN, CY].map(nameOf);
  const boardOf = async (who, name) => (await as(who, 'query', 'list_boards')).boards.find((b) => b.name === name);

  // 1. The Host makes Design with Ana and Ben, and marks Cy as Admin.
  openAs('admin');
  await until(`${listReady} && ${menuItem('People')}`);
  clickJs(menuItem('People'));
  await until(rowWith(ana));
  click('dialog[open] .people-groups');
  await until(q('dialog[open] .groups-new'));
  click('dialog[open] .groups-new');
  await until(q('dialog[open] .steps-name-form input'));
  fill('dialog[open] .steps-name-form input', 'Design');
  submit('dialog[open] .steps-name-form');
  await until(q('dialog[open] .groups-add'));
  click('dialog[open] .groups-add');
  const tick = (name) => `[...document.querySelectorAll('dialog[open] .pana-checkbox-input')].find(r => r.querySelector('.pana-checkbox-input__label').textContent === ${JSON.stringify(name)})?.querySelector('input')`;
  await until(`${tick(ana)} && ${tick(ben)}`);
  for (const name of [ana, ben]) clickJs(tick(name));
  click('dialog[open] .groups-add-picked');
  await until(`${rowWith(ana)} && ${rowWith(ben)} && ${q('dialog[open] .groups-add')}`);
  assert.equal(evalJs(`!!${rowWith(cy)}`), false, 'only Ana and Ben are in Design');
  click('dialog[open] .panel-back');
  await until(q('dialog[open] .groups-new'));
  click('dialog[open] .panel-back');
  await until(`${rowWith(cy)} && ${q('dialog[open] .people-groups')}`);
  // Every row has its own menu: take the one Cy's button controls.
  clickJs(`[...document.getElementById(${rowWith(cy)}.querySelector('button[aria-label^="More for"]').getAttribute('aria-controls'))
    .querySelectorAll('[role=menuitem]')].find(e => e.textContent.trim() === 'Make Admin')`);
  await until(`${rowWith(cy)}.querySelector('.pana-badge')?.textContent === 'Admin'`);
  assert.match(evalJs(`${rowWith(ana)}.textContent`), /Design/, 'Ana\'s row shows her Group');
  ab('press', 'Escape');
  const groups = (await as('admin', 'query', 'list_groups')).groups;
  const design = groups.find((g) => g.name === 'Design'); // beside the Group install.sh starts with
  assert.deepEqual(design.people.map((p) => p.display_name).sort(), [ana, ben].sort());
  assert.equal((await as(CY, 'query', 'list_boards')).is_admin, true, 'Cy is an Admin');
  console.log('ok 1: the Host makes a Group in People -> Groups, adds Ana and Ben, and marks Cy as Admin');

  // 2. Ana creates a board with "No group", then puts it in Design.
  openAs(ANA);
  await until(`${listReady} && ${newButton}`);
  assert.equal(evalJs(`!!${menuItem('People')}`), false, 'a Collaborator has no People');
  click('.list-actions .pana-button--primary');
  await until(q('dialog[open] .newboard-group [role=combobox]'));
  assert.equal(evalJs(`${q('dialog[open] .newboard-group [role=combobox]')}.textContent.trim()`), 'No group', '"No group" first');
  fill('dialog[open] .panel-form input', "Ana's plan");
  submit('dialog[open] form');
  await until(`${boardReady} && ${q('.board-name')}.textContent === "Ana's plan"`);
  const boardId = (await boardOf(ANA, "Ana's plan")).id;
  assert.equal((await boardOf(ANA, "Ana's plan")).group_id, null, 'a new board has no Group');
  assert.equal(await boardOf(BEN, "Ana's plan"), undefined, 'Ben does not see it yet');
  clickJs(membersButton());
  const groupButton = 'dialog[open] .members-group';
  const groupToggle = 'dialog[open] [data-section=group] .members-toggle';
  const directToggle = 'dialog[open] [data-section=direct] .members-toggle';
  await until(q(groupButton));
  click(groupButton);
  await until(menuItem('Design'));
  clickJs(menuItem('Design'));
  await until(q('dialog[open] .members-confirm .pana-button--primary'));
  assert.equal(evalJs("document.querySelectorAll('dialog[open]').length"), 1);
  assert.ok(evalJs(`${q('dialog[open] .members-confirm')}.textContent.includes("${BEN}")`), 'Group preview uses email');
  click('dialog[open] .members-confirm .pana-button--primary');
  await until(`${q(groupButton)}?.textContent.trim() === 'Design'`);
  assert.equal(evalJs(`${q(directToggle)}.ariaExpanded`), 'true');
  assert.equal(evalJs(`${q(groupToggle)}.ariaExpanded`), 'false');
  assert.equal(evalJs(`!!${rowWith(BEN)}`), false);
  fill('dialog[open] .members > .pana-typeahead input', ben);
  await until(rowWith(BEN));
  assert.equal(evalJs(`${rowWith(BEN)}.querySelector('.pana-list__description').textContent`), ben);
  assert.equal(evalJs(`!!${rowWith(BEN)}.querySelector('button, .members-fixed')`), false, 'no per-person Group role in search');
  fill('dialog[open] .members > .pana-typeahead input', '');
  assert.equal(evalJs(`${q(groupToggle)}.ariaExpanded`), 'false');
  click(groupToggle);
  await until(rowWith(BEN));
  assert.equal(evalJs("document.querySelectorAll('dialog[open] .members-row').length"), 2, 'Owner appears only once');
  ab('press', 'Escape');
  const shared = await boardOf(ANA, "Ana's plan");
  assert.deepEqual([shared.group_name, shared.group_role], ['Design', 'editor']);
  console.log('ok 2: a Collaborator creates a board with "No group", then puts it in Design ("can edit") in "Who has access"');

  // 3. Ben, in Design with no row: an editor, in three languages.
  const viaBen = await boardOf(BEN, "Ana's plan");
  assert.deepEqual([viaBen.role, viaBen.via], ['editor', 'group']);
  for (const lang of LANGS) {
    await as(BEN, 'event', 'set_language', { lang });
    openAs(BEN);
    await until(`${listReady} && ${card("Ana's plan")} && document.documentElement.lang === ${JSON.stringify(lang)}`);
    await pick(filterCombo, T(lang, 'list.shared'));
    await until(card("Ana's plan"));
    assert.equal(evalJs(titles), "Ana's plan", `${lang}: "Shared with me" keeps the Group's board`);
    assert.equal(evalJs(badgeOf("Ana's plan")), T(lang, 'role.editor'), `${lang}: the Editor Badge`);
    assert.equal(evalJs(`!!${card("Ana's plan")}.querySelector('.list-more')`), false, `${lang}: an editor has no card menu`);
    assert.equal(evalJs(`!!${menuItem(T(lang, 'list.people'))}`), false, `${lang}: no People for a Collaborator`);
    evalJs(`${card("Ana's plan")}.querySelector('.pana-card__target').click(), true`);
    await until(boardReady);
    await sleep(500);
    assert.equal(evalJs(`!!${byText('.board-notices *', T(lang, 'board.viewOnly'))}`), false, `${lang}: no view-only banner`);
    assert.equal(evalJs(undoHidden), false, `${lang}: an editor has undo`);
    clickJs(membersButton(lang));
    await until(q('dialog[open] .members-group__line'));
    assert.equal(evalJs(`${q('dialog[open] h2')}.textContent`), T(lang, 'members.title', { board: "Ana's plan" }));
    assert.equal(evalJs(`${q('dialog[open] .members-group__line')}.textContent`),
      T(lang, 'members.groupLine', { group: 'Design', role: T(lang, 'members.groupEdit') }), `${lang}: the Group line`);
    assert.ok(evalJs(`!!${rowWith(ANA)}`), `${lang}: Owner email`);
    fill('dialog[open] .members > .pana-typeahead input', 'BEN@');
    await until(rowWith(T(lang, 'members.you', { name: BEN })));
    assert.equal(evalJs(`!!${q('dialog[open] .members-add')} || !!${q('dialog[open] [role=combobox]')}`), false, `${lang}: read-only`);
    ab('press', 'Escape');
  }
  await as(BEN, 'event', 'set_language', { lang: '' });
  console.log('ok 3: a Group member with no row sees the board under "Shared with me" as an Editor and edits (en, es, pt)');

  // 4. Ana gives Ben a row of his own, "can view": his row beats the Group's "can edit".
  openAs(ANA, `&board=${boardId}`);
  await until(`${boardReady} && ${membersButton()}`);
  clickJs(membersButton());
  await until(q('dialog[open] .members-add'));
  fill('dialog[open] .members-pick input', ben);
  const addRole = q('dialog[open] .members-add [aria-checked=true]');
  assert.equal(evalJs(`${addRole}.textContent.trim()`), T('en', 'members.groupEdit'), '"can edit" by default');
  click('dialog[open] .members-add [data-value=viewer]');
  submit('dialog[open] .members-add');
  await until(`${rowWith(BEN)}?.querySelector('.members-role')`);
  assert.equal(evalJs(`${rowWith(BEN)}.querySelector('.members-role').textContent.trim()`), T('en', 'members.groupView'));
  assert.ok(evalJs(`${rowWith(BEN)}.textContent.includes("Also in Design")`));
  click(groupToggle);
  assert.equal(evalJs("document.querySelectorAll('dialog[open] .members-row').length"), 2, 'no duplicate in the Group');
  clickJs(`${rowWith(BEN)}.querySelector('.members-role')`);
  clickJs(menuItem('Use Design access (can edit)'));
  await until(`${rowWith(BEN)} && !${rowWith(BEN)}.querySelector('button, .members-fixed')`);
  assert.equal((await boardOf(BEN, "Ana's plan")).via, 'group');
  assert.ok(evalJs(`${q('dialog[open] .pana-banner')}.textContent.includes("${BEN}")`));
  clickJs(byText('dialog[open] .pana-banner button', 'Undo'));
  await until(`${rowWith(BEN)}?.querySelector('.members-role')?.textContent.trim() === 'can view'`);
  ab('press', 'Escape');
  const ownRow = await boardOf(BEN, "Ana's plan");
  assert.deepEqual([ownRow.role, ownRow.via], ['viewer', 'row']);
  openAs(BEN, `&board=${boardId}`);
  await until(`${boardReady} && ${membersButton()}`);
  await until(byText('.board-notices *', T('en', 'board.viewOnly')));
  assert.equal(evalJs(undoHidden), true, 'a viewer has no undo');
  console.log('ok 4: the Owner gives a Group member an own row "can view", which beats the Group\'s "can edit"');

  // 5. Cy, an Admin: the board without being added, and the controls.
  const viaCy = await boardOf(CY, "Ana's plan");
  assert.deepEqual([viaCy.role, viaCy.via], ['admin', 'all']);
  for (const lang of LANGS) {
    await as(CY, 'event', 'set_language', { lang });
    openAs(CY);
    await until(`${listReady} && ${card("Ana's plan")} && document.documentElement.lang === ${JSON.stringify(lang)}`);
    assert.deepEqual(evalJs(moreItems), [T(lang, 'list.trash')], `${lang}: an Admin's More menu has Trash, not People`);
    assert.equal(evalJs(badgeOf("Ana's plan")), '', `${lang}: no Badge on a board an Admin reaches by the mark`);
    assert.equal(evalJs(`!!${card("Ana's plan")}.querySelector('.list-more')`), true, `${lang}: an Admin has the card menu`);
    clickJs(`${card("Ana's plan")}.querySelector('.list-more')`);
    clickJs(menuItem(T(lang, 'members.menu')));
    await until(q('dialog[open] .members-pick input'));
    assert.equal(evalJs(`${q('dialog[open] .members-pick input')}.placeholder`), T(lang, 'members.find'));
    assert.equal(evalJs(`${rowWith(BEN)}.querySelector('.pana-list__description').textContent.startsWith("${ben}")`), true);
    ab('press', 'Escape');
  }
  await as(CY, 'event', 'set_language', { lang: '' });
  openAs(CY);
  await until(`${listReady} && ${card("Ana's plan")}`);
  await pick(filterCombo, 'Shared with me');
  await until(`!${card("Ana's plan")} && ${q('.list-filter-empty')}`);
  await pick(filterCombo, 'Design');
  await until(card("Ana's plan"));
  evalJs(`${card("Ana's plan")}.querySelector('.pana-card__target').click(), true`);
  await until(`${boardReady} && ${membersButton()}`);
  assert.equal(evalJs(undoHidden), false, 'an Admin edits');
  clickJs(membersButton());
  await until(q('dialog[open] .members-add'));
  assert.equal(evalJs(`${q(groupButton)}.textContent.trim()`), 'Design', 'an Admin can change the Group');
  assert.equal(evalJs(`!!${rowWith(`${CY} (you)`)}`), false, 'Cy is not added to the board');
  assert.equal(evalJs(`${rowWith(BEN)}.querySelector('.members-role')?.textContent.trim()`), T('en', 'members.groupView'), 'an Admin can change rows');
  ab('press', 'Escape');
  console.log('ok 5: an Admin sees the board without being added, gets an editable "Who has access", and has no People');

  // #198. Two people named Dana Vélez, one in People and one in the Circle.
  // Open Share from the board card on a narrow desktop.
  const twin = 'dana.velez.with.a.long.address.to.check.wrapping@another.example.com';
  await as('admin', 'event', 'add_person', { email: twin, display_name: 'Dana Vélez' });
  ab('set', 'viewport', '390', '844');
  openAs(ANA);
  await until(`${listReady} && ${card("Ana's plan")}`);
  clickJs(`${card("Ana's plan")}.querySelector('.list-more')`);
  clickJs(menuItem('Who has access'));
  const picker = 'dialog[open] .members-pick input';
  const form = 'dialog[open] .members-add';
  const options = 'dialog[open] .members-pick .pana-typeahead__option-text > :first-child';
  await until(q(picker));
  fill(picker, 'dana velez');
  assert.deepEqual(evalJs(`[...document.querySelectorAll('${options}')].map(el => el.textContent)`), [twin, DANA]);
  assert.ok(evalJs(`${q(form + ' [type=submit]')}.disabled`), 'a repeated name needs a choice');
  assert.ok(evalJs(`${q(options)}.scrollWidth <= ${q(options)}.clientWidth`), 'long suggestion wraps');
  evalJs(`document.querySelectorAll('${options}')[1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), true`);
  assert.equal(evalJs(`${q(picker)}.value`), DANA, 'selection shows the Circle address');
  submit(form);
  await until(rowWith(DANA));
  assert.equal(evalJs(`!!${rowWith(twin)}`), false);
  fill(picker, twin);
  assert.equal(evalJs(`${q('dialog[open] .members-selected:not([hidden])')}.textContent`), twin, 'full selection below a short input');
  submit(form);
  await until(rowWith(twin));
  assert.ok(evalJs(`${q('dialog[open] .members > [role=status]')}.textContent.includes("${twin}")`), 'Add announces the email');
  fill(picker, DANA);
  assert.equal(evalJs(`${q('dialog[open] .pana-typeahead__empty')}.textContent`), T('en', 'members.alreadyAdded'));
  fill(picker, '');
  assert.ok(evalJs(`${rowWith(twin)}.scrollWidth <= ${rowWith(twin)}.clientWidth`), 'long address fits with Role menu');
  const roleButton = (email) => `${rowWith(email)}.querySelector('.members-role')`;
  assert.ok(evalJs(`${roleButton(DANA)}.ariaLabel.includes("${DANA}")`));
  clickJs(roleButton(DANA));
  clickJs(`[...document.querySelectorAll('[role=menuitemradio]')].find(e => e.checkVisibility() && e.textContent.trim() === 'can view')`);
  await until(`${roleButton(DANA)}.textContent.trim() === 'can view'`);
  assert.equal(evalJs(`${roleButton(twin)}.textContent.trim()`), 'can edit');
  assert.equal(evalJs(`${q('dialog[open] .members > [role=status]')}.textContent`), T('en', 'members.nowViewer', { name: DANA }));
  const removeDana = async () => {
    clickJs(roleButton(DANA));
    clickJs(`[...document.querySelectorAll('[role=menuitem]')].find(e => e.checkVisibility() && e.textContent.trim() === 'Remove access')`);
    await until(`!${rowWith(DANA)} && ${rowWith(twin)} && ${q('dialog[open] .pana-banner')}?.textContent.includes("${DANA}")`);
  };
  await removeDana();
  clickJs(byText('dialog[open] .pana-banner button', 'Undo'));
  await until(`${roleButton(DANA)}.textContent.trim() === 'can view'`);
  assert.equal(evalJs(`${roleButton(twin)}.textContent.trim()`), 'can edit');
  await removeDana();
  ab('press', 'Escape');
  ab('set', 'viewport', '1280', '900');
  console.log('ok #198: Share from the card distinguishes two Danas through Add, Role, Remove and Undo');

  // 6. Dana, with no access: nothing.
  openAs(DANA);
  await until(`${listReady} && ${q('.pana-empty-state')}`);
  assert.equal(evalJs(`!!${card("Ana's plan")}`), false, 'Dana does not see the board');
  assert.equal((await as(DANA, 'query', 'list_boards')).boards.length, 0);
  assert.equal((await as(DANA, 'query', 'get_board', { board_id: boardId }, { ok: false })).error, 'not_member');
  console.log('ok 6: a Collaborator with no access does not see the board');

  // 7. Ben on a phone: read-only, in Portuguese.
  ab('set', 'viewport', '390', '844');
  await as(BEN, 'event', 'set_language', { lang: 'pt' });
  openAs(BEN, '&phone=1');
  await until(`${listReady} && ${card("Ana's plan")} && document.documentElement.lang === 'pt'`);
  assert.equal(evalJs(`!!${newButton} || !!${q('.list-actions .list-more')} || !!${card("Ana's plan")}.querySelector('.list-more')`), false,
    'the phone list is read-only');
  assert.equal(evalJs(badgeOf("Ana's plan")), T('pt', 'role.viewer'), 'his own Role, even on a phone');
  evalJs(`${card("Ana's plan")}.querySelector('.pana-card__target').click(), true`);
  await until(`${q('.board-loading')}.hidden && ${q('.board-name--phone')}`);
  assert.equal(evalJs(`${q('.board-title .pana-badge')}.textContent`), T('pt', 'phone.viewOnly'));
  assert.equal(evalJs(`!!${q('.board-tools')} || !!${membersButton('pt')}`), false, 'no tools and no Members on a phone');
  assert.equal(evalJs(`!!${q('.board-phone-hint')}`), true);
  await as(BEN, 'event', 'set_language', { lang: '' });
  ab('set', 'viewport', '1280', '800');
  console.log('ok 7: on a phone a Group member sees the board read-only, with nothing that changes boards');
  console.log('groups: all passed');
} finally {
  try { ab('close'); } catch { /* already closed */ }
  server?.kill();
  rmSync(data, { recursive: true, force: true });
}
