// Browser flows (whiteboard-frontend.md, section 22, flows 1 and 10, plus members
// and roles), driven by agent-browser against dev/server.py:
//   1. the admin boots to an empty list, names themself in People, creates a board;
//   2. Mia, Ana and Ben open Whiteboard once and type their names (first visit);
//   3. the admin marks Mia as a manager in the People list, opens the Circle step
//      and goes back; Ben sees no "New board";
//   4. Mia creates "Retro", picks Ana (editor) and Ben (viewer) from the People list,
//      and Dana from the admin's Circle (not yet in People);
//   5. Ana sees it as editor (no Rename), Ben as viewer with "View only";
//   6. Eve, not a member, gets a Toast for a ?board= link;
//   7. Mia removes Ben; his link no longer opens the board;
//   8. the admin makes Ana a manager; Mia hands the board to Ana and becomes an editor;
//   9. a start whose list fails shows Retry, and Retry opens the linked board;
//  10. Ana adds a sticky and types; after a reload it is saved (section 22, flow 2);
//  11. Mia, in a second session, sees Ana's new sticky within 2 seconds (flow 3);
//  12. Mia selects a sticky: Ana sees Mia's hold and cannot take it (flow 4);
//  13. offline: Ana's change waits under the Banner and lands when calls work (flow 6);
//  14. quick-add (issue #17): at 50%, 100% and 200% the pointer travels from a
//      sticky to each of its four pluses without losing them, and a click adds a
//      neighbour of the same colour and width; the side handle switches the
//      width; the options bar has no Width control and does not cover a plus.
//  15. shapes and text (step 4): Ana draws a rectangle (click), an ellipse (drag)
//      and a diamond, writes in each, fills and resizes the rectangle; a text
//      box by drag holds bold, a numbered list nested to three levels and a
//      link; after a reload and in Mia's session the text is the same; Ben, a
//      viewer, opens the link with a click.
//  16. arrows (step 5): Ana draws an arrow from a rectangle to an ellipse with
//      the arrow tool; Mia sees it; Ana moves the rectangle and Mia the ellipse,
//      and in both sessions the arrow stays on both; elbow style; a label by
//      double-click, edited again with Enter; deleting the ellipse leaves a
//      free end where the arrow ended, for both and after a reload.
//  17. sections and lock (step 6): Ana draws a section around two stickies and
//      names it; Mia sees it; Ana drags it by its name and both stickies inside
//      move for both, the one outside stays. Refused change (section 22, flow
//      5): Mia, offline, nudges a sticky; Ana locks it; when Mia is back her move
//      is refused, undone on her screen, with a Toast. Mia cannot drag it, unlocks
//      it and moves it. A locked section does not move. All of it after a reload.
//  18. tables (step 7): Ana places a 2 by 3 table from the table tool's
//      Popover and types in two cells, Tab between them; Mia sees both. Mia
//      adds a row after the first with its plus, then Ana adds one at the
//      same spot: both rows stay. Mia widens a column by its line and deletes
//      a column by its handle; Ana sees both. Ana fills cells until the table
//      would pass 90 KB: the host refuses it and she sees why.
//  19. voting (step 10; section 22, flow 9): Ana starts a round of 2 votes each;
//      Ana and Mia enter voting mode and vote, take a vote back by its dot, run
//      out of votes and get a hint on an arrow; neither sees the other's votes;
//      Ben, a viewer joining late, gets all his votes and votes; after "End
//      vote" all see the same totals, the top ones highlighted, and no names;
//      then a 1-minute round counts down for Ana and Ben, turns to the warning
//      style near the end (its end moved closer in the database) and ends by
//      itself with the same results for both (step 14);
//      Ana clears the results.
//  20. the phone view (step 12; section 22, flow 7; issue #44): the admin's list
//      offers no changes on a phone; Mia, an editor, opens the
//      board with ?phone=1 at 390 by 844: no tools, the "Best on a computer"
//      Banner, "View only"; S places nothing; two fingers pinch to zoom and one
//      pans; Ana's new sticky shows within 2 seconds; a tap opens a link.
//  21. a viewer (step 12; section 22, flow 8): Ben gets the hand tool only, no
//      undo, no Export, three rows in the shortcuts panel, and opens a link with
//      a click. Flow 19 has him vote.
//  22. finishing (step 12): Ana exports the whole board as a PNG (too tall, so
//      made smaller, with a Toast) and one section at 1x and 2x; "?" opens the shortcuts panel; the first-use tips show
//      once, then never after a reload; a new board shows the empty-board hint,
//      which goes with its first sticky and comes back when it is deleted; the
//      hidden list names the sticky, and focusing its item selects it.
//  24. looks (spec #178, part C): every control on the board is the small size
//      and side by side at one height, and only the active tool has the accent
//      fill; while typing in a text box the formatting bar changes its size
//      (the whole box, one undo step), a sticky's bar has no size, and a
//      selected text box's options bar has none either; the options bar's
//      arrow style is pressed icon buttons, worked with the keyboard.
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
const session = `whiteboard-flows-${process.pid}`;
const session2 = `whiteboard-flows2-${process.pid}`;
let used2 = false;

function abIn(name, ...args) {
  return execFileSync('agent-browser', ['--session', name, ...args], { encoding: 'utf8', timeout: 120000 }).trim();
}
const ab = (...args) => abIn(session, ...args);
// A second person, in their own browser session.
const ab2 = (...args) => { used2 = true; return abIn(session2, ...args); };
function evalIn(run, js) {
  const out = run('eval', js);
  try { return JSON.parse(out); } catch { return out.replace(/^"|"$/g, ''); }
}
const evalJs = (js) => evalIn(ab, js);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function untilIn(run, js, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    let v = null;
    try {
      v = evalIn(run, `(() => { try { const v = (${js}); return v instanceof Node ? true : v; } catch { return null; } })()`);
    } catch { /* the page is still loading */ }
    if (v && v !== 'false' && v !== 'null' && v !== 'undefined') return v;
    await sleep(250);
  }
  throw new Error(`timed out waiting for: ${js}`);
}
const until = (js, ms) => untilIn(ab, js, ms);

// The canvas is opaque: read it through window.whiteboardDebug, and press on an
// element by dispatching pointer events at its centre on screen.
const stickyWith = (text) => `whiteboardDebug.elements().find(e => e.text && e.text.s === ${JSON.stringify(text)})`;
const pressOn = (elJs, { shift = false } = {}) => `(() => {
  const el = ${elJs}; if (!el) return false;
  const cam = whiteboardDebug.camera(); const o = document.querySelector('.board-overlay'); const r = o.getBoundingClientRect();
  const x = r.left + (el.x + el.w / 2 - cam.x) * cam.zoom, y = r.top + (el.y + el.h / 2 - cam.y) * cam.zoom;
  for (const type of ['pointerdown', 'pointerup']) o.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, buttons: type === 'pointerdown' ? 1 : 0, isPrimary: true, shiftKey: ${shift} }));
  return true; })()`;
const pressAt = (bx, by) => `(() => {
  const cam = whiteboardDebug.camera(); const o = document.querySelector('.board-overlay'); const r = o.getBoundingClientRect();
  const x = r.left + (${bx} - cam.x) * cam.zoom, y = r.top + (${by} - cam.y) * cam.zoom;
  for (const type of ['pointerdown', 'pointerup']) o.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, buttons: type === 'pointerdown' ? 1 : 0, isPrimary: true }));
  return true; })()`;
const key = (k, opts = {}) => `(document.querySelector('.board-area').focus(), document.querySelector('.board-area').dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, ...${JSON.stringify(opts)} })), true)`;
const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
const click = (sel) => evalJs(`(${q(sel)}).click(), true`);
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.textContent.trim() === ${JSON.stringify(text)})`;
// Type into an input the way a person does: set the value and fire input.
const fill = (sel, value) => evalJs(`(() => { const i = ${q(sel)}; i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const submit = (sel) => evalJs(`(${q(sel)}).requestSubmit(), true`);
// The People button of the list (step 9 put Trash, also secondary, before it).
const peopleButton = `[...document.querySelectorAll('[role=menuitem]')].find(b => b.textContent.trim().startsWith('People'))`; // in the More menu
const toastSeen = (text) => until(`[...document.querySelectorAll('.pana-toast')].some(t => t.textContent.includes(${JSON.stringify(text)}))`);
const cardRole = `[...document.querySelectorAll('.list-card')].map(c => c.querySelector('.list-card__title').textContent + '|' + c.querySelector('.pana-badge').textContent).join(',')`;

let server;
const data = mkdtempSync(path.join(tmpdir(), 'whiteboard-flows-'));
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
  evalJs(`${peopleButton}.click(), true`);
  // The admin is the list's first row; with no name yet it offers "Add your name".
  await until(`${q('dialog[open] .people-admin__add')}?.textContent === 'Add your name'`);
  assert.equal(evalJs(`!!${q('dialog[open] .people-admin [role=switch]')}`), false, 'no Manager switch on the admin row');
  click('dialog[open] .people-admin__add');
  await until(q('dialog[open] .panel-form input'));
  fill('dialog[open] .panel-form input', 'Juan');
  submit('dialog[open] .panel-form');
  await toastSeen('Your name was saved.');
  await until(`${q('dialog[open] .people-admin .pana-list__title')}?.textContent === 'Juan'`);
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
  await until(peopleButton);
  evalJs(`${peopleButton}.click(), true`);
  await until(rowWith('mia@example.com'));
  await until(`[...document.querySelectorAll('dialog[open] .members-row .pana-list__title')].map(e => e.textContent).join(',') === 'Ana,Ben,Mia'`, 5000);
  await clickWhen(`${rowWith('mia@example.com')}?.querySelector('[role=switch]')`);
  await toastSeen('Mia can now create boards.');
  // "Add from Circle" swaps the Dialog's body: one Dialog, a back Button to the list.
  click('dialog[open] .people-from-circle');
  await until(`${q('dialog[open] .people-back')} && ${q('dialog[open] .people-circle__list')}`);
  assert.equal(evalJs('document.querySelectorAll("dialog[open]").length'), 1, 'the Circle step is not a second Dialog');
  assert.equal(evalJs(`[...document.querySelectorAll('dialog[open] .pana-checkbox-input__label')].map(e => e.textContent).join(',')`), 'Cy Moreno,Dana Vélez');
  click('dialog[open] .people-back');
  await until(`${q('dialog[open] .people-from-circle')} && ${rowWith('mia@example.com')}`);
  console.log('ok flow 3: the admin makes Mia a manager; the Circle step goes back to the list');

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
  // Dana is only in the host's Circle: offered as such, and added in one step.
  fill('dialog[open] .members-pick input', 'dana velez');
  await until(`(${q('dialog[open] .pana-typeahead__list')}?.textContent || '').includes("Dana Vélez")
    && ${q('dialog[open] .pana-typeahead__list')}.textContent.includes("From the admin's Circle")`);
  await addPerson('Dana Vélez', 'Editor');
  const rows = `[...document.querySelectorAll('dialog[open] .members-row')].map(r => r.querySelector('.pana-list__title').textContent + ':' + (r.querySelector('[role=combobox]')?.textContent.trim() || r.querySelector('.pana-badge').textContent)).join(',')`;
  try {
    await until(`${rows} === 'Juan:Admin,Mia (you):Owner,Ana:Editor,Ben:Viewer,Dana Vélez:Editor'`, 5000);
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
  console.log('ok flow 4: Mia creates a board, adds Ana and Ben from the People list and Dana from the Circle, renames it');

  // 5. Each person sees the board with their role.
  ab('open', `${base}?as=ana@example.com&theme=light`);
  assert.equal(await until(cardRole), 'Retro|Editor');
  assert.match(evalJs(`${q('.list-card__meta')}.textContent`), /^Edited /); // no "Hosted by" since issue #174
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
  await until(peopleButton);
  evalJs(`${peopleButton}.click(), true`);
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

  // 10. A sticky: placed with the sticky tool, typed in, closed; a reload keeps it.
  const boardReady = `${q('.board-loading')}.hidden && window.whiteboardDebug && whiteboardDebug.version() !== null`;
  await until(boardReady);
  evalJs(`${q('button[aria-label="Sticky note"]')}.click(), true`);
  evalJs(pressAt(0, 0));
  await until(q('.board-editor'));
  evalJs(`(document.querySelector('.board-editor').focus(), document.execCommand('insertText', false, 'First idea'), true)`);
  evalJs(`document.querySelector('.board-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
  await until(`!${q('.board-editor')} && !whiteboardDebug.busy() && ${stickyWith('First idea')}?.version > 0`);
  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(boardReady);
  assert.equal(evalJs(`${stickyWith('First idea')}.author_name`), 'Ana');
  console.log('ok flow 10: a sticky is placed, written in and still there after a reload');

  // 11. Mia opens the board in a second session; Ana adds a sticky through the
  //     sync loop; Mia sees it within 2 seconds.
  ab2('open', `${base}?as=mia@example.com&board=${boardId}`);
  await untilIn(ab2, boardReady);
  await untilIn(ab2, stickyWith('First idea'));
  evalJs(`${q('button[aria-label="Sticky note"]')}.click(), true`);
  evalJs(pressAt(400, 0));
  await until(q('.board-editor'));
  evalJs(`(document.querySelector('.board-editor').focus(), document.execCommand('insertText', false, 'Second idea'), true)`);
  // From Ana closing the editor to the text on Mia's screen (each check costs a
  // round trip of the test tool, so this is an upper bound).
  const sent = Date.now();
  evalJs(`document.querySelector('.board-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
  await untilIn(ab2, stickyWith('Second idea'), 5000);
  const lag = Date.now() - sent;
  assert.ok(lag < 2000, `Mia saw the sticky after ${lag} ms`);
  await until(`!whiteboardDebug.busy() && ${stickyWith('Second idea')}?.version > 0`);
  console.log(`ok flow 11: a change shows in the other session in ${lag} ms`);

  // 12. Mia selects "First idea": Ana sees Mia's hold, cannot select it, and a
  //     press on it says who has it.
  evalJs(`${q('button[aria-label="Select"]')}.click(), true`);
  evalIn(ab2, `${q('button[aria-label="Select"]')}.click(), true`);
  evalIn(ab2, pressOn(stickyWith('First idea')));
  await untilIn(ab2, `whiteboardDebug.selection().length === 1`);
  await until(`Object.values(whiteboardDebug.held()).includes('Mia')`, 5000);
  evalJs(pressOn(stickyWith('First idea')));
  await toastSeen('Mia has this selected.');
  assert.equal(evalJs(`whiteboardDebug.selection().includes(${stickyWith('First idea')}.id)`), false, 'Ana could not select it');
  evalIn(ab2, key('Escape'));
  await until(`Object.keys(whiteboardDebug.held()).length === 0`, 8000);
  console.log('ok flow 12: the selection lock shows the holder and keeps others out');

  // 13. Offline: Ana's calls fail; the Banner shows and her change waits; when
  //     calls work again it lands, and Mia sees it.
  const syncUrl = '**/_api/events/sync*';
  const pullUrl = '**/_api/queries/pull*';
  ab('network', 'route', syncUrl, '--abort');
  ab('network', 'route', pullUrl, '--abort');
  evalJs(pressOn(stickyWith('Second idea')));
  await until(`whiteboardDebug.selection().length === 1`);
  const startX = evalJs(`${stickyWith('Second idea')}.x`);
  evalJs(key('ArrowRight', { shiftKey: true }));
  await until(`${q('.board-notices')}.textContent.includes("Can't reach the host")`, 10000);
  assert.equal(evalJs('whiteboardDebug.busy()'), true, 'the change waits');
  ab('network', 'unroute', syncUrl);
  ab('network', 'unroute', pullUrl);
  await until(`!whiteboardDebug.busy() && whiteboardDebug.status() === 'ok'`, 15000);
  await until(`!${q('.board-notices')}.textContent.includes("Can't reach")`);
  await untilIn(ab2, `${stickyWith('Second idea')}.x > ${startX}`, 5000);
  console.log('ok flow 13: offline changes wait under the Banner and land later');
  // 14. Quick-add (issue #17). For each zoom: one sticky, its colour picked in
  //     the options bar, and wide at 200% through the side handle.
  const overlayAt = `(() => { const o = document.querySelector('.board-overlay'); const r = o.getBoundingClientRect(); const cam = whiteboardDebug.camera();
    return { o, toClient: (bx, by) => [r.left + (bx - cam.x) * cam.zoom, r.top + (by - cam.y) * cam.zoom] }; })()`;
  const plusOf = (side) => `(() => { const z = whiteboardDebug.camera().zoom; const off = 20 + 6 / z; return {
    right: [el.x + el.w + off, el.y + el.h / 2], left: [el.x - off, el.y + el.h / 2],
    bottom: [el.x + el.w / 2, el.y + el.h + off], top: [el.x + el.w / 2, el.y - off] }[${JSON.stringify(side)}]; })()`;
  const ptr = (type, x, y) => `o.dispatchEvent(new PointerEvent('${type}', { bubbles: true, clientX: ${x}, clientY: ${y}, pointerId: 1, button: 0, buttons: ${type === 'pointerdown' ? 1 : 0}, isPrimary: true }))`;
  const zooms = [[0.5, 'pink', false], [1, 'blue', false], [2, 'green', true]];
  for (const [i, [zoom, color, wide]] of zooms.entries()) {
    const name = `Root ${zoom}`;
    const [rx, ry] = [3000 + i * 2000, 3000];
    evalJs(`whiteboardDebug.zoomTo(${zoom}), whiteboardDebug.lookAt(${rx + 100}, ${ry + 100}), true`);
    evalJs(`${q('button[aria-label="Sticky note"]')}.click(), true`);
    evalJs(pressAt(rx, ry));
    await until(q('.board-editor'));
    evalJs(`(document.querySelector('.board-editor').focus(), document.execCommand('insertText', false, ${JSON.stringify(name)}), true)`);
    evalJs(`document.querySelector('.board-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
    await until(`!${q('.board-editor')} && !whiteboardDebug.busy() && ${stickyWith(name)}?.version > 0`);
    evalJs(`${q('button[aria-label="Select"]')}.click(), true`);
    evalJs(pressOn(stickyWith(name)));
    await until(`whiteboardDebug.selection().length === 1 && ${q('.board-options')} && !${q('.board-options')}.hidden`);
    assert.equal(evalJs(`!!document.querySelector('.board-options [aria-label="Width"]')`), false, 'no Width control in the options bar');
    evalJs(`${q(`.board-swatch--${color}`)}.click(), true`);
    await until(`${stickyWith(name)}.color === ${JSON.stringify(color)}`);
    if (wide) {
      // The side handle: the middle of the selected sticky's right edge.
      evalJs(`(() => { const el = ${stickyWith(name)}; const { o, toClient } = ${overlayAt}; const [x, y] = toClient(el.x + el.w, el.y + el.h / 2);
        ${ptr('pointerdown', 'x', 'y')}; ${ptr('pointerup', 'x', 'y')}; return true; })()`);
      await until(`${stickyWith(name)}.wide === true`);
    }
    // The options bar does not cover the top plus of the selected sticky.
    const covered = evalJs(`(() => { const el = ${stickyWith(name)}; const { toClient } = ${overlayAt}; const [x, y] = toClient(...${plusOf('top')});
      const r = document.querySelector('.board-options').getBoundingClientRect(); const R = 11;
      return x + R > r.left && x - R < r.right && y + R > r.top && y - R < r.bottom; })()`);
    assert.equal(covered, false, `the options bar covers the top plus at ${zoom}`);
    evalJs(key('Escape'));
    await until(`whiteboardDebug.selection().length === 0`);
    await until(`!whiteboardDebug.busy()`);

    for (const side of ['right', 'bottom', 'left', 'top']) {
      // Travel in 2 px steps from the sticky's centre to the plus, then click it.
      const lost = evalJs(`(() => { const el = ${stickyWith(name)}; const { o, toClient } = ${overlayAt};
        const [cx, cy] = toClient(el.x + el.w / 2, el.y + el.h / 2); const [px, py] = toClient(...${plusOf(side)});
        const n = Math.ceil(Math.hypot(px - cx, py - cy) / 2);
        for (let k = 0; k <= n; k++) { const x = cx + (px - cx) * k / n, y = cy + (py - cy) * k / n;
          ${ptr('pointermove', 'x', 'y')}; if (whiteboardDebug.hover() !== el.id) return k + '/' + n; }
        window.__before = whiteboardDebug.elements().map(e => e.id);
        ${ptr('pointerdown', 'px', 'py')}; ${ptr('pointerup', 'px', 'py')}; return 'kept'; })()`);
      assert.equal(lost, 'kept', `the ${side} plus vanished on the way at ${zoom} (step ${lost})`);
      await until(q('.board-editor'));
      const made = evalJs(`(() => { const el = ${stickyWith(name)}; const n = whiteboardDebug.elements().find(e => !window.__before.includes(e.id));
        if (!n) return 'none'; const g = 40;
        const ok = { right: n.x === el.x + el.w + g && n.y === el.y, left: n.x + n.w + g === el.x && n.y === el.y,
          bottom: n.y === el.y + el.h + g && n.x === el.x, top: n.x === el.x && n.y + n.h + g <= el.y }[${JSON.stringify(side)}];
        return [n.color, n.wide, ok].join(','); })()`);
      assert.equal(made, `${color},${wide},true`, `the ${side} neighbour at ${zoom}`);
      if (side === 'right') {
        // While an editor is open the pluses are hidden: a click where the
        // root's left plus would be adds nothing (it only closes the editor).
        const added = evalJs(`(() => { const el = ${stickyWith(name)}; const { o, toClient } = ${overlayAt};
          const [cx, cy] = toClient(el.x + el.w / 2, el.y + el.h / 2); const [px, py] = toClient(...${plusOf('left')});
          for (let k = 0; k <= 20; k++) { const x = cx + (px - cx) * k / 20, y = cy + (py - cy) * k / 20; ${ptr('pointermove', 'x', 'y')}; }
          const ids = whiteboardDebug.elements().map(e => e.id); ${ptr('pointerdown', 'px', 'py')}; ${ptr('pointerup', 'px', 'py')};
          return whiteboardDebug.elements().filter(e => !ids.includes(e.id)).length; })()`);
        assert.equal(added, 0, `a hidden plus added a sticky at ${zoom}`);
      }
      evalJs(`document.querySelector('.board-editor')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
      await until(`!${q('.board-editor')}`);
      evalJs(key('Escape'));
      await until(`!whiteboardDebug.busy()`);
    }
  }
  console.log('ok flow 14: every quick-add plus can be reached and clicked at 50%, 100% and 200%');

  // 15. Shapes, text boxes, bold, lists and links (step 4).
  const withType = (type, text) => `whiteboardDebug.elements().find(e => e.type === ${JSON.stringify(type)} && e.text.s === ${JSON.stringify(text)})`;
  const drag = (x0, y0, x1, y1) => `(() => { const { o, toClient } = ${overlayAt}; const [ax, ay] = toClient(${x0}, ${y0}); const [bx, by] = toClient(${x1}, ${y1});
    ${ptr('pointerdown', 'ax', 'ay')}; for (let k = 1; k <= 8; k++) { const x = ax + (bx - ax) * k / 8, y = ay + (by - ay) * k / 8; ${ptr('pointermove', 'x', 'y')}; }
    ${ptr('pointerup', 'bx', 'by')}; return true; })()`;
  const typeIn = (text) => evalJs(`(document.querySelector('.board-editor').focus(), document.execCommand('insertText', false, ${JSON.stringify(text)}), true)`);
  const editorKey = (k, opts = {}) => evalJs(`document.querySelector('.board-editor').dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true, ...${JSON.stringify(opts)} })), true`);
  const closeEditor = async () => { editorKey('Escape'); await until(`!${q('.board-editor')} && !whiteboardDebug.busy()`); };
  evalJs(`whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(-2600, 3200), true`);
  const shapes = [['Rectangle', 'rect', 'Start', null], ['Ellipse', 'ellipse', 'Think', [-2600, 3000, -2400, 3120]], ['Diamond', 'diamond', 'Yes?', null]];
  for (const [i, [label, type, text, box]] of shapes.entries()) {
    evalJs(`${q(`button[aria-label="${label}"]`)}.click(), true`);
    if (box) evalJs(drag(...box)); else evalJs(pressAt(-3000 + i * 400, 3400));
    await until(q('.board-editor'));
    typeIn(text);
    await closeEditor();
    const el = evalJs(`JSON.stringify(${withType(type, text)})`);
    assert.ok(el && el !== 'undefined', `${type} with its text`);
    const got = JSON.parse(el);
    if (box) assert.deepEqual([got.w, got.h], [200, 120], 'the ellipse has the dragged size');
    else assert.deepEqual([got.w, got.h], [200, 200], `the ${type} has the default size`);
    assert.equal(got.fill, 'blue', `a new ${type} is blue`);
    assert.equal(evalJs(`${q('button[aria-label="Select"]')}.getAttribute('aria-pressed')`), 'true', 'back to Select');
  }
  // Fill and resize the rectangle.
  evalJs(pressOn(withType('rect', 'Start')));
  await until(`whiteboardDebug.selection().length === 1 && ${q('.board-options [aria-label="No fill"]')}`);
  evalJs(`${q('.board-swatch--green')}.click(), true`);
  await until(`${withType('rect', 'Start')}.fill === 'green'`);
  evalJs(`${q('.board-options [aria-label="No fill"]')}.click(), true`);
  await until(`${withType('rect', 'Start')}.fill === 'none'`);
  evalJs(`(() => { const el = ${withType('rect', 'Start')}; return ${drag('el.x + el.w', 'el.y + el.h', 'el.x + el.w + 100', 'el.y + el.h + 60')}; })()`);
  await until(`${withType('rect', 'Start')}.w === 300 && ${withType('rect', 'Start')}.h === 260 && !whiteboardDebug.busy()`);
  evalJs(key('Escape'));
  // A text box by drag: fixed width, with bold, a nested numbered list and a link.
  evalJs(`${q('button[aria-label="Text"]')}.click(), true`);
  evalJs(drag(-3000, 3800, -2700, 3830));
  await until(q('.board-editor'));
  typeIn('Plan');
  evalJs(`document.execCommand('selectAll'), true`);
  editorKey('b', { ctrlKey: true });
  editorKey('End');
  evalJs(`(() => { const s = getSelection(); s.selectAllChildren(document.querySelector('.board-editor')); s.collapseToEnd(); return true; })()`);
  editorKey('Enter');
  evalJs(`${q('.board-format button[aria-label="Numbered list"]')}.click(), true`);
  typeIn('One');
  editorKey('Enter');
  editorKey('Tab');
  typeIn('Two');
  editorKey('Enter');
  editorKey('Tab');
  typeIn('Three');
  editorKey('Enter');
  editorKey('Enter');
  typeIn('see docs');
  evalJs(`(() => { const s = getSelection(); s.modify('extend', 'backward', 'word'); return String(s); })()`);
  evalJs(`${q('.board-format button[aria-label="Link"]')}.click(), true`);
  await until(`!${q('.board-format__link')}.hidden`);
  fill('.board-format__link input', 'example.com/docs');
  submit('.board-format__link');
  await until(`${q('.board-editor a')}`);
  await closeEditor();
  const want = { s: 'Plan\nOne\nTwo\nThree\nsee docs', marks: [{ bold: [0, 4] }, { link: [23, 27], href: 'https://example.com/docs' },
    { line: 1, list: 'number', level: 1 }, { line: 2, list: 'number', level: 2 }, { line: 3, list: 'number', level: 3 }] };
  const textBox = `whiteboardDebug.elements().find(e => e.type === 'text')`;
  assert.deepEqual(JSON.parse(evalJs(`JSON.stringify(${textBox}.text)`)), want, 'the text box text');
  assert.deepEqual(JSON.parse(evalJs(`JSON.stringify([${textBox}.w, ${textBox}.fixed_width])`)), [300, true], 'a dragged text box keeps its width');
  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(boardReady);
  await until(textBox);
  assert.deepEqual(JSON.parse(evalJs(`JSON.stringify(${textBox}.text)`)), want, 'the text after a reload');
  await untilIn(ab2, `JSON.stringify(${textBox}?.text) === ${JSON.stringify(JSON.stringify(want))}`, 5000);
  // Ben, as a viewer, opens the link with a click.
  await openMembers();
  await addPerson('Ben', 'Viewer');
  click('dialog[open] [data-dialog-close]');
  ab2('open', `${base}?as=ben@example.com&board=${boardId}`);
  await untilIn(ab2, `${boardReady} && whiteboardDebug.role() === 'viewer' && ${textBox}`);
  const opened = evalIn(ab2, `(() => { window.__opened = []; HTMLAnchorElement.prototype.click = function () { window.__opened.push(this.href + ' ' + this.target); };
    const el = ${textBox}; const b = whiteboardDebug.drawnBox(el.id);
    for (let y = b.y; y < b.y + b.h; y += 4) for (let x = b.x; x < b.x + b.w; x += 4) {
      if (whiteboardDebug.linkAt(x, y)) { const { o, toClient } = ${overlayAt}; const [cx, cy] = toClient(x + 2, y + 2);
        ${ptr('pointerdown', 'cx', 'cy')}; ${ptr('pointerup', 'cx', 'cy')}; return window.__opened.join(','); } }
    return 'no link found'; })()`);
  assert.equal(opened, 'https://example.com/docs _blank', 'a viewer opens the link in a new tab');
  console.log('ok flow 15: shapes, fill, resize, a text box with bold, lists and a link, the same after a reload, for Mia, and for a viewer');

  // 16. Arrows (step 5), with Ana (ab) and Mia (ab2) on the same board.
  ab2('open', `${base}?as=mia@example.com&board=${boardId}`);
  await untilIn(ab2, `${boardReady} && whiteboardDebug.role() === 'editor'`);
  evalJs(key('Escape'));
  evalJs(`whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(-2600, 5300), true`);
  evalIn(ab2, `whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(-2600, 5300), true`);
  for (const [label, at, text] of [['Rectangle', [-3000, 5200], 'From'], ['Ellipse', [-2200, 5500], 'To']]) {
    evalJs(`${q(`button[aria-label="${label}"]`)}.click(), true`);
    evalJs(pressAt(...at));
    await until(q('.board-editor'));
    typeIn(text);
    await closeEditor();
  }
  const fromEl = withType('rect', 'From');
  const toEl = withType('ellipse', 'To');
  const theArrow = `whiteboardDebug.elements().find(e => e.type === 'arrow')`;
  // An end sits on the middle of a side of its element's drawn box: the side
  // it stores, or with none, one of the four.
  const onSide = (elJs, side, p) => `(() => { const b = whiteboardDebug.drawnBox((${elJs}).id); const m = {
    top: [b.x + b.w / 2, b.y], right: [b.x + b.w, b.y + b.h / 2], bottom: [b.x + b.w / 2, b.y + b.h], left: [b.x, b.y + b.h / 2] };
    return Object.entries(m).some(([k, q]) => (!${side} || k === ${side}) && Math.abs(q[0] - ${p}[0]) < 0.5 && Math.abs(q[1] - ${p}[1]) < 0.5); })()`;
  const endsOn = `(() => { const a = ${theArrow}; if (!a) return false; const r = whiteboardDebug.route(a.id); if (!r) return false;
    const l = r[r.length - 1]; return ${onSide(fromEl, 'a.from_anchor', 'r[0]')} && ${onSide(toEl, 'a.to_anchor', 'l')}; })()`;
  evalJs(`${q('button[aria-label="Arrow"]')}.click(), true`);
  evalJs(`(() => { const a = ${fromEl}, b = ${toEl}; return ${drag('a.x + a.w / 2', 'a.y + a.h / 2', 'b.x + 10', 'b.y + b.h / 2')}; })()`);
  await until(`${theArrow} && !whiteboardDebug.busy()`);
  const made = JSON.parse(evalJs(`JSON.stringify((() => { const a = ${theArrow}; return [a.from_id === (${fromEl}).id, a.to_id === (${toEl}).id, a.to_anchor, a.style, a.from_point, a.to_point]; })())`));
  // Pressed in the middle of the rectangle: no side, it faces the ellipse.
  // Let go by the ellipse's left dot: that side.
  assert.deepEqual(made, [true, true, 'left', 'straight', null, null], 'the arrow joins the rectangle to the ellipse');
  assert.equal(evalJs(`${theArrow}.from_anchor`), null, 'a start inside the rectangle takes no side');
  assert.equal(evalJs(`${q('button[aria-label="Select"]')}.getAttribute('aria-pressed')`), 'true', 'back to Select after an arrow');
  assert.equal(evalJs(`whiteboardDebug.selection()[0] === (${theArrow}).id`), true, 'the new arrow is selected');
  await untilIn(ab2, `${theArrow} && ${endsOn}`, 5000);
  // Ana moves the rectangle; Mia moves the ellipse. Both see the arrow follow.
  evalJs(key('Escape'));
  evalJs(`(() => { const a = ${fromEl}; return ${drag('a.x + 20', 'a.y + 20', 'a.x - 180', 'a.y - 230')}; })()`);
  await until(`${fromEl}.y === 5100 - 250 && !whiteboardDebug.busy() && ${endsOn}`);
  await untilIn(ab2, `${fromEl}.y === 5100 - 250 && ${endsOn}`, 5000);
  evalIn(ab2, `(() => { const a = ${toEl}; return ${drag('a.x + 100', 'a.y + 100', 'a.x + 400', 'a.y + 250')}; })()`);
  await untilIn(ab2, `${toEl}.x === -2300 + 300 && !whiteboardDebug.busy() && ${endsOn}`);
  await until(`${toEl}.x === -2300 + 300 && ${endsOn}`, 5000);
  evalIn(ab2, key('Escape'));
  // Elbow: every segment is level or upright, and the ends stay on.
  evalJs(`(() => { const r = whiteboardDebug.route((${theArrow}).id); const m = [(r[0][0] + r[1][0]) / 2, (r[0][1] + r[1][1]) / 2];
    return ${pressAt('m[0]', 'm[1]')}; })()`);
  await until(`whiteboardDebug.selection()[0] === (${theArrow}).id && ${q('.board-options button[aria-label="Elbow"]')}`);
  evalJs(`${q('.board-options button[aria-label="Elbow"]')}.click(), true`);
  const square = `(() => { const r = whiteboardDebug.route((${theArrow}).id); return r.length > 2 && r.slice(1).every((p, i) => p[0] === r[i][0] || p[1] === r[i][1]); })()`;
  await until(`${theArrow}.style === 'elbow' && ${square} && ${endsOn} && !whiteboardDebug.busy()`);
  await untilIn(ab2, `${theArrow}.style === 'elbow' && ${square} && ${endsOn}`, 5000);
  // A label: double-click the arrow and type; then Enter edits it again.
  evalJs(key('Escape'));
  // Half a unit above the line, as a whole-pixel click can land: still the arrow.
  evalJs(`(() => { const r = whiteboardDebug.route((${theArrow}).id); const { o, toClient } = ${overlayAt};
    const [x, y] = toClient((r[0][0] + r[1][0]) / 2, (r[0][1] + r[1][1]) / 2 - 0.5);
    o.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: x, clientY: y })); return true; })()`);
  await until(`${q('.board-editor')} && whiteboardDebug.editing() === (${theArrow}).id`);
  assert.equal(evalJs(`${q('.board-editor')}.getAttribute('aria-label')`), 'Arrow label');
  typeIn('maybe');
  await closeEditor();
  await until(`${theArrow}.label.s === 'maybe'`);
  evalJs(key('Enter'));
  await until(`whiteboardDebug.editing() === (${theArrow}).id`);
  evalJs(`document.execCommand('selectAll'), true`);
  typeIn('yes');
  await closeEditor();
  await until(`${theArrow}.label.s === 'yes' && whiteboardDebug.labelBox((${theArrow}).id)`);
  await untilIn(ab2, `${theArrow}.label.s === 'yes' && whiteboardDebug.labelBox((${theArrow}).id)`, 5000);
  // The label is part of the arrow: a click on it selects the arrow.
  evalJs(key('Escape'));
  evalJs(`(() => { const b = whiteboardDebug.labelBox((${theArrow}).id); return ${pressAt('b.x + b.w / 2', 'b.y + b.h / 2')}; })()`);
  await until(`whiteboardDebug.selection()[0] === (${theArrow}).id`);
  // Deleting the ellipse leaves a free end where the arrow ended.
  const lastEnd = JSON.parse(evalJs(`JSON.stringify((() => { const r = whiteboardDebug.route((${theArrow}).id); return r[r.length - 1].map(Math.round); })())`));
  evalJs(key('Escape'));
  evalJs(pressOn(toEl));
  await until(`whiteboardDebug.selection()[0] === (${toEl}).id`);
  evalJs(key('Delete'));
  const freed = `(() => { const a = ${theArrow}; return !!a && !${toEl} && a.to_id === null && a.from_id === (${fromEl}).id
    && JSON.stringify(a.to_point) === ${JSON.stringify(JSON.stringify(lastEnd))}; })()`;
  await until(`${freed} && !whiteboardDebug.busy()`);
  await untilIn(ab2, freed, 5000);
  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(boardReady);
  await until(`${freed} && whiteboardDebug.route((${theArrow}).id) && ${theArrow}.label.s === 'yes'`);
  console.log('ok flow 16: an arrow follows both ends for both people, turns elbow, takes a label, and keeps a free end when its element goes');
  // 17. Sections and lock (step 6), with Ana (ab) and Mia (ab2) on the same board.
  evalJs(key('Escape'));
  evalIn(ab2, key('Escape'));
  evalJs(`whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(-2400, 7600), true`);
  evalIn(ab2, `whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(-2400, 7600), true`);
  for (const [text, at] of [['In A', [-2800, 7500]], ['In B', [-2500, 7550]], ['Out', [-1900, 7500]]]) {
    evalJs(`${q('button[aria-label="Sticky note"]')}.click(), true`);
    evalJs(pressAt(...at));
    await until(q('.board-editor'));
    typeIn(text);
    await closeEditor();
    evalJs(key('Escape'));
  }
  const theSection = `whiteboardDebug.elements().find(e => e.type === 'section')`;
  evalJs(`${q('button[aria-label="Section"]')}.click(), true`);
  evalJs(drag(-3000, 7300, -2300, 7750));
  await until(`${theSection} && whiteboardDebug.naming() === (${theSection}).id && ${q('.board-section-name input')}`);
  evalJs(`(() => { const i = ${q('.board-section-name input')}; i.value = 'Plan'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true; })()`);
  await until(`${theSection}.name === 'Plan' && !whiteboardDebug.naming() && !whiteboardDebug.busy()`);
  assert.deepEqual(JSON.parse(evalJs(`JSON.stringify((() => { const s = ${theSection}; return [s.x, s.y, s.w, s.h, s.color]; })())`)),
    [-3000, 7300, 700, 450, 'blue']);
  await untilIn(ab2, `${theSection} && ${theSection}.name === 'Plan'`, 5000);
  // Ana drags the section by its name: what is inside its frame goes with it.
  const where = (text) => `[${stickyWith(text)}.x, ${stickyWith(text)}.y]`;
  const before = JSON.parse(evalJs(`JSON.stringify([${where('In A')}, ${where('In B')}, ${where('Out')}])`));
  evalJs(key('Escape'));
  evalJs(`(() => { const b = whiteboardDebug.nameBox((${theSection}).id); return ${drag('b.x + 20', 'b.y + b.h / 2', 'b.x + 120', 'b.y + b.h / 2 + 150')}; })()`);
  const movedAll = `(() => { const s = ${theSection}; const p = [${where('In A')}, ${where('In B')}, ${where('Out')}];
    return s.x === -2900 && s.y === 7450 && JSON.stringify(p) === ${JSON.stringify(JSON.stringify([
    [before[0][0] + 100, before[0][1] + 150], [before[1][0] + 100, before[1][1] + 150], before[2]]))}; })()`;
  await until(`${movedAll} && !whiteboardDebug.busy()`);
  await untilIn(ab2, movedAll, 5000);
  // Refused change (whiteboard-frontend.md, section 22, flow 5). Mia is offline
  // and nudges "In A"; meanwhile Ana locks it. When Mia is back, the server
  // refuses her move: it is undone on her screen and a Toast says why.
  const syncUrl2 = '**/_api/events/sync*';
  const pullUrl2 = '**/_api/queries/pull*';
  ab2('network', 'route', syncUrl2, '--abort');
  ab2('network', 'route', pullUrl2, '--abort');
  evalIn(ab2, pressOn(stickyWith('In A')));
  await untilIn(ab2, `whiteboardDebug.selection().length === 1`);
  const lockedX = evalJs(`${stickyWith('In A')}.x`);
  evalIn(ab2, key('ArrowRight', { shiftKey: true }));
  await untilIn(ab2, `${stickyWith('In A')}.x > ${lockedX} && whiteboardDebug.busy()`);
  await until(`Object.keys(whiteboardDebug.held()).length === 0`, 8000);
  evalJs(pressOn(stickyWith('In A')));
  await until(`whiteboardDebug.selection().length === 1`);
  evalJs(key('L', { ctrlKey: true, shiftKey: true }));
  await until(`${stickyWith('In A')}.locked === true && !whiteboardDebug.busy()`);
  evalJs(key('Escape'));
  await until(`whiteboardDebug.selection().length === 0`);
  ab2('network', 'unroute', syncUrl2);
  ab2('network', 'unroute', pullUrl2);
  await untilIn(ab2, `[...document.querySelectorAll('.pana-toast')].some(t => t.textContent.includes('This element is locked.'))`, 15000);
  await untilIn(ab2, `!whiteboardDebug.busy() && ${stickyWith('In A')}.locked === true && ${stickyWith('In A')}.x === ${lockedX}`, 5000);
  assert.equal(evalJs(`${stickyWith('In A')}.x`), lockedX, 'the refused move never reached Ana');
  // Mia cannot drag it now; she unlocks it (Ctrl+Shift+L) and then it moves.
  evalIn(ab2, `(() => { const a = ${stickyWith('In A')}; return ${drag('a.x + 100', 'a.y + 100', 'a.x + 300', 'a.y + 100')}; })()`);
  await sleep(500);
  assert.equal(evalIn(ab2, `${stickyWith('In A')}.x === ${lockedX} && !whiteboardDebug.busy()`), true, 'a locked sticky does not move');
  evalIn(ab2, `whiteboardDebug.selection().length === 1 || (${pressOn(stickyWith('In A'))})`);
  await untilIn(ab2, `whiteboardDebug.selection().length === 1`);
  evalIn(ab2, key('L', { ctrlKey: true, shiftKey: true }));
  await untilIn(ab2, `${stickyWith('In A')}.locked === false && !whiteboardDebug.busy()`);
  evalIn(ab2, key('ArrowDown', { shiftKey: true }));
  await untilIn(ab2, `${stickyWith('In A')}.y > ${before[0][1] + 150} && !whiteboardDebug.busy()`);
  await until(`${stickyWith('In A')}.locked === false && ${stickyWith('In A')}.y > ${before[0][1] + 150}`, 5000);
  evalIn(ab2, key('Escape'));
  // A locked section does not move, for Mia either.
  await until(`Object.keys(whiteboardDebug.held()).length === 0`, 8000);
  evalJs(`(() => { const s = ${theSection}; return ${pressAt('s.x + 1', 's.y + 200')}; })()`);
  await until(`whiteboardDebug.selection()[0] === (${theSection}).id`);
  evalJs(key('L', { ctrlKey: true, shiftKey: true }));
  await until(`${theSection}.locked === true && !whiteboardDebug.busy()`);
  evalJs(key('Escape'));
  await untilIn(ab2, `${theSection}.locked === true && Object.keys(whiteboardDebug.held()).length === 0`, 8000);
  evalIn(ab2, `(() => { const b = whiteboardDebug.nameBox((${theSection}).id); return ${drag('b.x + 20', 'b.y + b.h / 2', 'b.x + 220', 'b.y + b.h / 2')}; })()`);
  await sleep(500);
  assert.equal(evalIn(ab2, `${theSection}.x === -2900 && !whiteboardDebug.busy()`), true, 'a locked section does not move');
  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(boardReady);
  await until(`${theSection}.name === 'Plan' && ${theSection}.locked === true && ${theSection}.x === -2900 && ${stickyWith('Out')}.x === ${before[2][0]}`);
  console.log('ok flow 17: a section moves what is inside it for both, a locked element refuses a move from someone else, and unlocking frees it');
  // 18. Tables (step 7), with Ana (ab) and Mia (ab2) on the same board.
  evalJs(key('Escape'));
  evalIn(ab2, key('Escape'));
  evalIn(ab2, `whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(-2600, 6400), true`);
  evalJs(`whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(-2600, 6400), true`);
  evalJs(`${q('button[aria-label="Table"]')}.click(), true`);
  await until(`${q('.board-table-picker')}.matches(':popover-open')`);
  evalJs(`(() => { const [r, c] = document.querySelectorAll('.board-table-picker input'); r.value = '2'; c.value = '3'; return true; })()`);
  evalJs(pressAt(-2600, 6400));
  const theTable = `whiteboardDebug.elements().find(e => e.type === 'table')`;
  const cellOf = (r, c) => `(${theTable}).row_ids[${r}] + ':' + (${theTable}).col_ids[${c}]`;
  const cellText = (r, c) => `(((${theTable}).cells[${cellOf(r, c)}]) || {}).s`;
  await until(`${theTable} && whiteboardDebug.editCell() === ${cellOf(0, 0)} && ${q('.board-editor')}`);
  assert.deepEqual(JSON.parse(evalJs(`JSON.stringify([(${theTable}).row_ids.length, (${theTable}).col_ids.length])`)), [2, 3]);
  assert.equal(evalJs(`${q('.board-editor')}.getAttribute('aria-label')`), 'Table cell');
  typeIn('Item');
  editorKey('Tab');
  await until(`whiteboardDebug.editCell() === ${cellOf(0, 1)} && ${q('.board-editor')}`);
  typeIn('Owner');
  await closeEditor();
  await until(`${cellText(0, 0)} === 'Item' && ${cellText(0, 1)} === 'Owner' && !whiteboardDebug.busy()`);
  await untilIn(ab2, `${cellText(0, 0)} === 'Item' && ${cellText(0, 1)} === 'Owner'`, 5000);
  // Ana lets go; Mia selects the table and adds a row after the first with its plus.
  evalJs(key('Escape'));
  await untilIn(ab2, `!whiteboardDebug.held()[(${theTable}).id]`, 5000);
  evalIn(ab2, pressOn(theTable));
  await untilIn(ab2, `whiteboardDebug.selection()[0] === (${theTable}).id`);
  // The row plus shows only while the pointer is near the row handles.
  const rowPlus = (r) => `(() => { const g = whiteboardDebug.tableGeo((${theTable}).id); const { o, toClient } = ${overlayAt};
    const [x0] = toClient(g.x, g.y); const [, y] = toClient(g.x, g.rows[${r}].y + g.rows[${r}].h); const x = x0 - 26;
    ${ptr('pointermove', 'x', 'y')}; ${ptr('pointerdown', 'x', 'y')}; ${ptr('pointerup', 'x', 'y')}; return true; })()`;
  const firstRow = evalJs(`(${theTable}).row_ids[0]`);
  evalIn(ab2, rowPlus(0));
  await untilIn(ab2, `(${theTable}).row_ids.length === 3 && !whiteboardDebug.busy()`);
  const miaRow = evalIn(ab2, `(${theTable}).row_ids[1]`);
  evalIn(ab2, key('Escape'));
  await until(`(${theTable}).row_ids.length === 3 && !whiteboardDebug.held()[(${theTable}).id]`, 5000);
  evalJs(pressOn(theTable));
  await until(`whiteboardDebug.selection()[0] === (${theTable}).id`);
  evalJs(rowPlus(0));
  await until(`(${theTable}).row_ids.length === 4 && !whiteboardDebug.busy()`);
  const order = (run) => JSON.parse(evalIn(run, `JSON.stringify((${theTable}).row_ids)`));
  const anaRows = order(ab);
  assert.equal(anaRows[0], firstRow);
  assert.equal(anaRows[2], miaRow, "Mia's row stays");
  assert.ok(![firstRow, miaRow].includes(anaRows[1]), "Ana's row goes right after the first, before Mia's");
  await untilIn(ab2, `JSON.stringify((${theTable}).row_ids) === ${JSON.stringify(JSON.stringify(anaRows))}`, 5000);
  // Mia widens the first column by its line, and deletes the last column by its handle.
  evalJs(key('Escape'));
  await untilIn(ab2, `!whiteboardDebug.held()[(${theTable}).id]`, 5000);
  evalIn(ab2, pressOn(theTable));
  await untilIn(ab2, `whiteboardDebug.selection()[0] === (${theTable}).id`);
  evalIn(ab2, `(() => { const g = whiteboardDebug.tableGeo((${theTable}).id); const x = g.x + g.cols[0].w, y = g.y + 20;
    return ${drag('x', 'y', 'x + 60', 'y')}; })()`);
  const firstCol = evalJs(`(${theTable}).col_ids[0]`);
  await untilIn(ab2, `(${theTable}).col_widths[${JSON.stringify(firstCol)}] === 220 && !whiteboardDebug.busy()`);
  evalIn(ab2, `(() => { const g = whiteboardDebug.tableGeo((${theTable}).id); const c = g.cols[2]; const { o, toClient } = ${overlayAt};
    const [x, y] = toClient(c.x + c.w / 2, g.y); const yy = y - 10; ${ptr('pointerdown', 'x', 'yy')}; ${ptr('pointerup', 'x', 'yy')}; return true; })()`);
  await untilIn(ab2, `whiteboardDebug.tablePart() && whiteboardDebug.tablePart().kind === 'col'`);
  evalIn(ab2, key('Delete'));
  await untilIn(ab2, `(${theTable}).col_ids.length === 2 && !whiteboardDebug.busy()`);
  await until(`(${theTable}).col_ids.length === 2 && (${theTable}).col_widths[${JSON.stringify(firstCol)}] === 220
    && (${theTable}).w === 220 + 160 && ${cellText(0, 0)} === 'Item'`, 5000);
  // Too big: Ana fills cells with 9,000 two-byte letters each; the fifth would pass 90 KB.
  evalIn(ab2, key('Escape'));
  await until(`!whiteboardDebug.held()[(${theTable}).id]`, 5000);
  evalJs(pressOn(theTable));
  await until(`whiteboardDebug.selection()[0] === (${theTable}).id`);
  evalJs(key('Enter'));
  for (let i = 0; i < 5; i++) {
    await until(`${q('.board-editor')} && whiteboardDebug.editCell() === ${cellOf(Math.floor(i / 2), i % 2)}`);
    evalJs(`(document.querySelector('.board-editor').focus(), document.execCommand('selectAll'), document.execCommand('insertText', false, 'é'.repeat(9000)), true)`);
    if (i < 4) editorKey('Tab');
  }
  await closeEditor();
  await toastSeen('This table is too big to save');
  await until(`(${cellText(1, 1)} || '').length === 9000 && !(${cellText(2, 0)}) && !whiteboardDebug.busy()`);
  console.log('ok flow 18: a table from the Popover, cells and Tab, rows added at the same spot by two people, a column widened and deleted, and too big refused');
  // 19. Voting (step 10), with Ana (ab, the owner) and Mia (ab2) on the board.
  ab2('open', `${base}?as=mia@example.com&board=${boardId}`);
  await untilIn(ab2, boardReady);
  evalJs(key('Escape'));
  evalJs(`whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(-2600, 9400), true`);
  evalIn(ab2, `whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(-2600, 9400), true`);
  for (const [text, at] of [['Vote A', [-2900, 9300]], ['Vote B', [-2400, 9300]]]) {
    evalJs(`${q('button[aria-label="Sticky note"]')}.click(), true`);
    evalJs(pressAt(...at));
    await until(q('.board-editor'));
    typeIn(text);
    await closeEditor();
  }
  await untilIn(ab2, `${stickyWith('Vote A')} && ${stickyWith('Vote B')}`, 5000);
  const myVote = 'whiteboardDebug.vote()';
  // Ana starts a round: 2 votes each.
  assert.equal(evalJs(`${q('.board-vote-button')}.textContent.trim()`), 'Vote');
  click('.board-vote-button');
  await until(q('dialog[open] .vote-form'));
  fill('dialog[open] .vote-form input[type=text]', 'Which first?');
  fill('dialog[open] .vote-form .stepper input', '2');
  submit('dialog[open] .vote-form');
  await until(`!${q('dialog[open]')} && whiteboardDebug.voting() && ${myVote}.left === 2`);
  // Mia enters voting mode with her next pull. One bar holds the round (#215):
  // the question, her votes left, the clock and "Started by …"; only the
  // starter gets "End for all" (#210).
  await untilIn(ab2, `whiteboardDebug.voting() && ${myVote}.left === 2 && ${q('.board-vote-bar')}`, 5000);
  assert.match(evalIn(ab2, `${q('.board-vote-bar')}.textContent`), /^Which first\?2 left[23]:\d\dStarted by /);
  assert.match(evalIn(ab2, `${q('.board-vote-bar .board-vote-clock')}.textContent`), /^[23]:\d\d$/);
  assert.equal(evalIn(ab2, `!!${byText('.board-vote-bar button', 'End for all')}`), false, 'only the starter ends it');
  assert.equal(evalJs(`!!${byText('.board-vote-bar button', 'End for all')}`), true);
  // The label stays "Vote" so the toolbar does not move (issue #42); a dot shows the running round.
  // Ana is already voting, so the button does not invite her to click to vote.
  assert.equal(evalJs(`${q('.board-vote-button')}.textContent.trim()`), 'Vote');
  assert.equal(evalJs(`!!${q('.board-vote-button .board-vote-button__live')}`), true);
  assert.equal(evalJs(`${q('.board-vote-button')}.getAttribute('aria-label')`), 'Vote');
  const voteA = `(${stickyWith('Vote A')}).id`;
  const voteB = `(${stickyWith('Vote B')}).id`;
  const mine = (run) => JSON.parse(evalIn(run, `JSON.stringify((() => { const v = ${myVote}, a = ${voteA}, b = ${voteB}; return [v.mine[a] || 0, v.mine[b] || 0, v.left, 'totals' in v]; })())`));
  // Ana: two on A, then none left; one back by clicking its dot; one on B.
  evalJs(pressOn(stickyWith('Vote A')));
  await until(`${myVote}.left === 1 && !whiteboardDebug.voteBusy()`);
  evalJs(pressOn(stickyWith('Vote A')));
  await until(`${myVote}.left === 0 && !whiteboardDebug.voteBusy()`);
  evalJs(pressOn(stickyWith('Vote B')));
  await toastSeen('You have no votes left.');
  assert.deepEqual(mine(ab), [2, 0, 0, false]);
  assert.equal(evalJs('whiteboardDebug.selection().length'), 0, 'a click in voting mode does not select');
  const pressDot = (idJs) => `(() => { const b = whiteboardDebug.voteBox(${idJs}); const o = document.querySelector('.board-overlay'); const r = o.getBoundingClientRect();
    const x = r.left + b.x + b.w - 9, y = r.top + b.y + 9;
    for (const type of ['pointerdown', 'pointerup']) o.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, buttons: type === 'pointerdown' ? 1 : 0, isPrimary: true }));
    return true; })()`;
  evalJs(pressDot(voteA));
  await until(`${myVote}.left === 1 && !whiteboardDebug.voteBusy()`);
  evalJs(pressOn(stickyWith('Vote B')));
  await until(`${myVote}.left === 0 && !whiteboardDebug.voteBusy()`);
  await sleep(300);
  assert.deepEqual(mine(ab), [1, 1, 0, false]);
  // Mia: one on B. An arrow cannot get votes.
  evalIn(ab2, pressOn(stickyWith('Vote B')));
  await untilIn(ab2, `${myVote}.left === 1 && !whiteboardDebug.voteBusy()`);
  evalIn(ab2, `(() => { const r = whiteboardDebug.route((${theArrow}).id); const m = [(r[0][0] + r[1][0]) / 2, (r[0][1] + r[1][1]) / 2];
    return ${pressAt('m[0]', 'm[1]')}; })()`);
  await untilIn(ab2, `[...document.querySelectorAll('.pana-toast')].some(t => t.textContent.includes("You can't vote on this."))`);
  // Neither sees the other's votes, and nobody sees totals while it runs.
  await sleep(1500);
  assert.deepEqual(mine(ab2), [0, 1, 1, false]);
  assert.deepEqual(mine(ab), [1, 1, 0, false]);
  // Ben, a viewer, opens the board late: voting mode with all his votes. Two on A.
  ab2('open', `${base}?as=ben@example.com&board=${boardId}`);
  await untilIn(ab2, `${boardReady} && whiteboardDebug.role() === 'viewer' && whiteboardDebug.voting() && ${myVote}.left === 2`);
  evalIn(ab2, `whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(-2600, 9400), true`);
  evalIn(ab2, pressOn(stickyWith('Vote A')));
  await untilIn(ab2, `${myVote}.left === 1 && !whiteboardDebug.voteBusy()`);
  evalIn(ab2, pressOn(stickyWith('Vote A')));
  await untilIn(ab2, `${myVote}.left === 0 && !whiteboardDebug.voteBusy()`);
  assert.deepEqual(mine(ab2), [2, 0, 0, false]);
  // Ana ends it for all, after the confirm: everyone sees the same totals, A
  // highest, and the results dialog. No names anywhere.
  evalJs(`${byText('.board-vote-bar button', 'End for all')}.click(), true`);
  await until(`[...document.querySelectorAll('dialog[open] button')].some(b => b.textContent === 'Keep voting')`);
  evalJs(`[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent === 'End for all').click(), true`);
  const totals = (run) => evalIn(run, `JSON.stringify((() => { const v = ${myVote}; return v && v.ended ? [v.totals[${voteA}], v.totals[${voteB}]] : null; })())`);
  await until(`${myVote} && ${myVote}.ended`);
  await untilIn(ab2, `${myVote} && ${myVote}.ended && !whiteboardDebug.voting()`, 5000);
  assert.equal(totals(ab), '[3,2]');
  assert.equal(totals(ab2), '[3,2]');
  const doneResults = `[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent === 'Done')`;
  await until(`!!${doneResults}`);
  await untilIn(ab2, `!!${doneResults}`, 5000);
  for (const run of [ab, ab2]) {
    const seen = evalIn(run, `JSON.stringify(${myVote}) + ${q('.board-vote-bar')}.textContent + ${q('dialog[open]')}.textContent`);
    assert.match(evalIn(run, `${q('dialog[open] .vote-results__row--winner')}.textContent`), /Vote A/);
    for (const name of ['Ana', 'Mia', 'Ben', 'user_', '@']) assert.ok(!seen.includes(name), `${name} in ${seen}`);
  }
  evalJs(`${doneResults}.click(), true`);
  evalIn(ab2, `${doneResults}.click(), true`);
  await until(`!${q('dialog[open]')}`);
  assert.match(evalIn(ab2, `${q('.board-vote-bar')}.textContent`), /^Which first\?Vote ended\. Most votes: Vote A \(3\)/);
  assert.equal(evalIn(ab2, `!!${byText('.board-vote-bar button', 'Clear from board')}`), false, 'a viewer cannot clear');
  assert.equal(evalJs(`!!${byText('.board-vote-bar button', 'Clear from board')}`), true);
  evalJs(`${byText('.board-vote-bar button', 'Clear from board')}.click(), true`);
  await until(`${myVote} === null && !${q('.board-vote-bar')}`);
  await untilIn(ab2, `${myVote} === null && !${q('.board-vote-bar')}`, 5000);
  // Step 14: a 1-minute round counts down and ends by itself.
  click('.board-vote-button');
  await until(q('dialog[open] .vote-form'));
  fill('dialog[open] .vote-form input[type=text]', 'Quick one?');
  assert.equal(evalJs(`${q('dialog[open] .time-picker__clock')}.textContent`), '3:00', '3 minutes unless changed');
  evalJs(`${q('dialog[open] .time-picker__preset[data-minutes="1"]')}.click(), true`);
  submit('dialog[open] .vote-form');
  await until(`${myVote} && !${myVote}.ended && ${myVote}.ends_in !== null`);
  await untilIn(ab2, `${myVote} && /^[01]:\\d\\d$/.test(${q('.board-vote-bar .board-vote-clock')}.textContent)`, 5000);
  assert.equal(evalIn(ab2, `!!${q('.board-vote-clock--running')}`), true);
  // The round's end comes closer: 8 seconds from now.
  execFileSync('python3', ['-c', `import sqlite3, time; c = sqlite3.connect(${JSON.stringify(path.join(data, 'whiteboard.db'))}); c.execute("UPDATE vote_rounds SET ends_at = ? WHERE ended_at IS NULL", (int(time.time()) + 8,)); c.commit()`]);
  await untilIn(ab2, `!!${q('.board-vote-clock--warn')}`, 8000);
  await until(`${myVote} && ${myVote}.ended`, 15000);
  await untilIn(ab2, `${myVote} && ${myVote}.ended && ${q('.board-vote-bar')}.textContent.includes('Nobody voted')`, 8000);
  // The round that ended by itself opens the results for both, and is now
  // the newest of two past votes (#216).
  await until(`!!${doneResults}`);
  evalJs(`${q('dialog[open] .pana-segmented__item[data-value="past"]')}.click(), true`);
  await until(`document.querySelectorAll('dialog[open] .vote-past__item').length === 2`);
  evalJs(`${doneResults}.click(), true`);
  await untilIn(ab2, `!!${doneResults}`, 5000);
  evalIn(ab2, `${doneResults}.click(), true`);
  await until(`!${q('dialog[open]')}`);
  evalJs(`${byText('.board-vote-bar button', 'Clear from board')}.click(), true`);
  await until(`${myVote} === null && !${q('.board-vote-bar')}`);
  console.log('ok flow 19: a round runs for Ana, Mia and Ben (a viewer, late), votes stay private, and the same totals show for all after the end; a 1-minute round ends by itself');

  // A link in the text box of flow 15, pressed on screen; answers what opened.
  const tapLink = (pointerType) => `(() => { window.__opened = []; HTMLAnchorElement.prototype.click = function () { window.__opened.push(this.href + ' ' + this.target); };
    const el = ${textBox}; const b = whiteboardDebug.drawnBox(el.id);
    whiteboardDebug.zoomTo(1); whiteboardDebug.lookAt(b.x + b.w / 2, b.y + b.h / 2);
    for (let y = b.y; y < b.y + b.h; y += 4) for (let x = b.x; x < b.x + b.w; x += 4) {
      if (whiteboardDebug.linkAt(x, y)) { const cam = whiteboardDebug.camera(); const o = document.querySelector('.board-overlay'); const r = o.getBoundingClientRect();
        const cx = r.left + (x + 2 - cam.x) * cam.zoom, cy = r.top + (y + 2 - cam.y) * cam.zoom;
        for (const type of ['pointerdown', 'pointerup']) o.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: cx, clientY: cy, pointerId: 7, pointerType: '${pointerType}', button: 0, buttons: type === 'pointerdown' ? 1 : 0, isPrimary: true }));
        return window.__opened.join(','); } }
    return 'no link found'; })()`;

  // 20. The phone view (section 22, flow 7): Mia, an editor, on a phone.
  ab2('set', 'viewport', '390', '844');
  // The admin's board list on a phone offers no changes (issue #44).
  ab2('open', `${base}?as=admin&phone=1`);
  await untilIn(ab2, q('.list-card'));
  assert.equal(evalIn(ab2, `document.querySelectorAll('.list-actions button, .list-more').length`), 0, 'no New board, Trash, People or card menu on a phone');
  ab2('open', `${base}?as=mia@example.com&board=${boardId}&phone=1`);
  await untilIn(ab2, `${boardReady} && whiteboardDebug.phone() && whiteboardDebug.role() === 'editor'`);
  assert.equal(evalIn(ab2, `!!${q('.board-toolbar')} || !!${q('.board-vote-button')} || !!${q('.board-menu')}`), false, 'no tools, no Vote, no board menu');
  assert.match(evalIn(ab2, `${q('.board-notices')}.textContent`), /Best on a computer\.On a phone you can look at the board, not change it\./);
  assert.equal(evalIn(ab2, `${q('.board-title .pana-badge')}.textContent`), 'View only');
  assert.equal(evalIn(ab2, `${q('.board-phone-hint')}.textContent`), 'Pinch to zoom · drag to move');
  assert.equal(evalIn(ab2, `document.querySelectorAll('.board-zoom button').length`), 2, 'the percentage and Fit');
  assert.equal(evalIn(ab2, `!!${q('.board-tip')}`), false, 'no tips on a phone');
  assert.ok(evalIn(ab2, 'whiteboardDebug.camera().zoom') >= 0.5, 'a board opens on a phone where text can be read');
  const phoneCount = evalIn(ab2, 'whiteboardDebug.elements().length');
  evalIn(ab2, `whiteboardDebug.lookAt(0, 0), ${key('s')}`);
  evalIn(ab2, pressAt(0, 0));
  await sleep(400);
  assert.equal(evalIn(ab2, 'whiteboardDebug.elements().length'), phoneCount, 'S and a tap place nothing on a phone');
  assert.equal(evalIn(ab2, '!!document.querySelector(".board-editor")'), false);
  // Two fingers spread from 100 to 200 pixels apart: twice the zoom; then one finger pans.
  const touch = `(type, id, x, y) => { const o = document.querySelector('.board-overlay'); const r = o.getBoundingClientRect();
    o.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: r.left + x, clientY: r.top + y, pointerId: id, pointerType: 'touch', button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: id === 1 })); }`;
  const zoomed = evalIn(ab2, `(() => { const t = ${touch}; whiteboardDebug.zoomTo(1); const z0 = whiteboardDebug.camera().zoom;
    t('pointerdown', 1, 150, 400); t('pointerdown', 2, 250, 400);
    for (let i = 1; i <= 5; i++) { t('pointermove', 1, 150 - 10 * i, 400); t('pointermove', 2, 250 + 10 * i, 400); }
    t('pointerup', 1, 100, 400); t('pointerup', 2, 300, 400);
    const c = whiteboardDebug.camera(); t('pointerdown', 3, 200, 300); t('pointermove', 3, 150, 250); t('pointerup', 3, 150, 250);
    const d = whiteboardDebug.camera(); return JSON.stringify([z0, Math.round(c.zoom * 100) / 100, Math.round((d.x - c.x) * c.zoom), Math.round((d.y - c.y) * c.zoom)]); })()`);
  assert.deepEqual(JSON.parse(zoomed), [1, 2, 50, 50], 'pinch zooms in, one finger pans');
  // Ana's new sticky shows on the phone.
  evalJs(key('Escape'));
  evalJs(`whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(6000, 16000), true`);
  evalJs(key('s'));
  evalJs(pressAt(6000, 16000));
  try {
    await until(q('.board-editor'), 5000);
  } catch (err) {
    console.log('flow 20 state:', evalJs(`JSON.stringify({ url: location.search, role: whiteboardDebug.role(), voting: whiteboardDebug.voting(), vote: whiteboardDebug.vote(),
      tool: [...document.querySelectorAll('.board-toolbar button')].find(b => b.getAttribute('aria-pressed') === 'true')?.value,
      sel: whiteboardDebug.selection(), n: whiteboardDebug.elements().length, cam: whiteboardDebug.camera(), dialog: !!document.querySelector('dialog[open]'),
      active: document.activeElement && document.activeElement.className })`));
    throw err;
  }
  typeIn('Seen on a phone');
  await closeEditor();
  await untilIn(ab2, stickyWith('Seen on a phone'), 2500);
  assert.equal(evalIn(ab2, tapLink('touch')), 'https://example.com/docs _blank', 'a tap opens a link on a phone');
  ab2('set', 'viewport', '1280', '800');
  console.log('ok flow 20: the phone view has no tools, says so, pinches to zoom, shows live changes and opens links');

  // 21. A viewer (section 22, flow 8): Ben.
  ab2('open', `${base}?as=ben@example.com&board=${boardId}`);
  await untilIn(ab2, `${boardReady} && whiteboardDebug.role() === 'viewer' && !whiteboardDebug.phone()`);
  assert.equal(evalIn(ab2, `[...document.querySelectorAll('.board-toolbar button')].map(b => b.value).join(',')`), 'hand');
  assert.equal(evalIn(ab2, `${q('.board-undo')}.hidden`), true, 'no undo for a viewer');
  evalIn(ab2, `${q('.board-menu')}.click(), true`);
  await untilIn(ab2, `[...document.querySelectorAll('[role=menuitem]')].some(i => i.textContent.trim() === 'Members')`);
  assert.equal(evalIn(ab2, `[...document.querySelectorAll('[role=menuitem]')].some(i => i.textContent.includes('Export'))`), false, 'no Export for a viewer');
  evalIn(ab2, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
  evalIn(ab2, key('?'));
  await untilIn(ab2, q('dialog[open] .help-list'));
  assert.equal(evalIn(ab2, `[...document.querySelectorAll('dialog[open] .help-row')].map(r => r.dataset.id).join(',')`), 'hand,fit,help');
  evalIn(ab2, `${q('dialog[open] [data-dialog-close]')}.click(), true`);
  await untilIn(ab2, `!${q('dialog[open]')}`);
  assert.equal(evalIn(ab2, tapLink('mouse')), 'https://example.com/docs _blank', 'a viewer opens a link with a click');
  console.log('ok flow 21: a viewer has the hand tool only, no undo or Export, the shortcuts for viewers, and opens links');

  // 22. Export, the shortcuts panel, the tips, the empty-board hint and the hidden list (step 12), as Ana.
  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(boardReady);
  const exportVia = async (what, double) => {
    evalJs(`window.__dl = []; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dl.push(this.download); }; true`);
    click('.board-menu');
    await until(`[...document.querySelectorAll('[role=menuitem]')].find(i => i.textContent.trim() === 'Export as PNG')`);
    evalJs(`[...document.querySelectorAll('[role=menuitem]')].find(i => i.textContent.trim() === 'Export as PNG').click(), true`);
    await until(q(`dialog[open] input[value=${what}]`));
    evalJs(`${q(`dialog[open] input[value=${what}]`)}.click(), true`);
    if (double) evalJs(`${q('dialog[open] .pana-switch')}.click(), true`);
    evalJs(`[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent.trim() === 'Export').click(), true`);
    await until(`!${q('dialog[open]')} && window.__dl.length === 1`);
    return JSON.parse(evalJs(`JSON.stringify([window.__dl[0], whiteboardDebug.lastExport()])`));
  };
  const [name1, one] = await exportVia('board', false);
  assert.equal(name1, `${evalJs(`${q('.board-name')}.textContent`)}.png`);
  assert.ok(one.width > 100 && one.height > 100 && one.bytes > 1000, JSON.stringify(one));
  assert.equal(one.count, evalJs('whiteboardDebug.elements().length'));
  // This board is taller than 16,384 pixels: the picture is made smaller, and a Toast says so.
  assert.ok(one.shrunk && Math.max(one.width, one.height) <= 16384, JSON.stringify(one));
  await toastSeen('made it smaller to fit');
  // One section, at 1x and 2x.
  const [, sec] = await exportVia('section', false);
  assert.ok(sec.count >= 1 && sec.count < one.count && !sec.shrunk, JSON.stringify(sec));
  const [, sec2] = await exportVia('section', true);
  assert.ok(Math.abs(sec2.width - 2 * sec.width) <= 1 && Math.abs(sec2.height - 2 * sec.height) <= 1, JSON.stringify([sec, sec2]));
  // "?" opens the shortcuts panel; an owner sees every row.
  evalJs(key('?'));
  await until(q('dialog[open] .help-list'));
  assert.equal(evalJs(`document.querySelectorAll('dialog[open] .help-row').length`), 25);
  click('dialog[open] [data-dialog-close]');
  await until(`!${q('dialog[open]')}`);
  // The tips: once, then never again in this browser.
  evalJs(`localStorage.removeItem('whiteboard.tips.v1'), true`);
  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(`${boardReady} && ${q('.board-tip')}`);
  assert.equal(evalJs(`${q('.board-tip')}.dataset.tip`), 'sticky');
  evalJs(`${byText('.board-tip button', 'Next')}.click(), true`);
  await until(`${q('.board-tip')}?.dataset.tip === 'move'`);
  evalJs(`${byText('.board-tip button', 'Got it')}.click(), true`);
  await until(`!${q('.board-tip')} && localStorage.getItem('whiteboard.tips.v1') === '["sticky","move","pana"]'`);
  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(boardReady);
  await sleep(500);
  assert.equal(evalJs(`!!${q('.board-tip')}`), false, 'the tips do not come back');
  // A new board: the hint shows, goes with the first sticky, comes back when it is deleted.
  ab('open', `${base}?as=ana@example.com`);
  await until(q('.list-actions .pana-button--primary'));
  click('.list-actions .pana-button--primary');
  await until(q('dialog[open] input'));
  fill('dialog[open] input', 'Empty one');
  submit('dialog[open] form');
  await until(`${boardReady} && ${q('.board-name')}.textContent === 'Empty one'`);
  await until(`!${q('.board-empty')}.hidden && ${q('.board-empty')}.textContent.includes('This board is empty')`);
  evalJs(key('s'));
  evalJs(pressAt(0, 0));
  await until(q('.board-editor'));
  typeIn('First idea');
  await closeEditor();
  await until(`${q('.board-empty')}.hidden`);
  // The hidden list names it; focusing its item selects it.
  await until(`[...document.querySelectorAll('.mirror__item')].some(b => b.textContent === 'Sticky: First idea, by Ana')`);
  assert.match(evalJs(`${q('.mirror')}.getAttribute('aria-label')`), /Empty one$/);
  evalJs(`${q('.mirror__item')}.dispatchEvent(new FocusEvent('focus')), true`);
  await until(`whiteboardDebug.selection()[0] === (${stickyWith('First idea')}).id && whiteboardDebug.focused()`);
  evalJs(`${q('.mirror__item')}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })), true`);
  await until(`!${stickyWith('First idea')} && !whiteboardDebug.busy()`);
  await until(`!${q('.board-empty')}.hidden`);
  console.log('ok flow 22: PNG export of the board (made smaller) and of a section at 1x and 2x, the shortcuts panel, the tips once, the empty-board hint, the hidden list');

  // 23. Keys after a click on a button (issue #36), with real clicks and key
  //     presses: a clicked button keeps the focus, and the next key still acts
  //     on the board. A dialog keeps its keys.
  const pressedTool = () => evalJs(`[...document.querySelectorAll('.board-toolbar button')].find(b => b.getAttribute('aria-pressed') === 'true')?.value`);
  const areaFocused = () => evalJs(`document.activeElement === ${q('.board-area')}`);
  // A real click must not land on a Toast left by an earlier step.
  const noToasts = () => evalJs(`document.querySelectorAll('.pana-toast').forEach(t => t.remove()), true`);
  noToasts();
  ab('click', '.board-toolbar button[value="hand"]');
  assert.equal(evalJs('document.activeElement.value'), 'hand', 'the clicked tool keeps the focus');
  ab('press', 'r');
  assert.equal(pressedTool(), 'rect', 'R after a click on the hand tool');
  assert.equal(areaFocused(), true, 'the focus is back on the board area');
  ab('click', '.board-zoom button[aria-label="Zoom out"]');
  ab('press', 'f');
  assert.equal(pressedTool(), 'section', 'F after a click on Zoom out');
  ab('click', '.board-zoom button[aria-label="Zoom out"]');
  ab('press', 'Escape');
  assert.equal(pressedTool(), 'select', 'Escape after a click on Zoom out');
  // The colour bar: a click on a swatch, then Ctrl+Z undoes it.
  evalJs(key('s'));
  evalJs(pressAt(0, 0));
  await until(q('.board-editor'));
  typeIn('Keys');
  await closeEditor();
  evalJs(pressOn(stickyWith('Keys')));
  await until(`${q('.board-options')} && !${q('.board-options')}.hidden && ${q('.board-options .board-swatch--blue')}`);
  const colourBefore = evalJs(`(${stickyWith('Keys')}).color`);
  noToasts();
  ab('click', '.board-options .board-swatch--blue');
  await until(`(${stickyWith('Keys')}).color === 'blue'`);
  ab('press', 'Control+z');
  await until(`(${stickyWith('Keys')}).color === ${JSON.stringify(colourBefore)}`);
  ab('press', 'Escape');
  // A dialog keeps its keys: S in the shortcuts panel picks no tool.
  ab('press', 'r');
  assert.equal(pressedTool(), 'rect');
  ab('press', '?');
  await until(q('dialog[open] .help-list'));
  ab('press', 's');
  assert.equal(pressedTool(), 'rect', 'S in a dialog picks no tool');
  ab('press', 'Escape');
  await until(`!${q('dialog[open]')}`);
  // The tips: after "Next" and after "Got it".
  evalJs(`localStorage.removeItem('whiteboard.tips.v1'), true`);
  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(`${boardReady} && ${q('.board-tip')}`);
  evalJs(`${byText('.board-tip button', 'Next')}.setAttribute('data-test', 'next'), true`);
  noToasts();
  ab('click', '.board-tip button[data-test="next"]');
  await until(`${q('.board-tip')}?.dataset.tip === 'move'`);
  ab('press', 'h');
  assert.equal(pressedTool(), 'hand', 'H after "Next"');
  evalJs(`${byText('.board-tip button', 'Got it')}.setAttribute('data-test', 'got'), true`);
  ab('click', '.board-tip button[data-test="got"]');
  await until(`!${q('.board-tip')}`);
  ab('press', 's');
  assert.equal(pressedTool(), 'sticky', 'S after "Got it"');
  console.log('ok flow 23: keys reach the board after a click on a tool, Zoom out, a swatch and a tip\'s buttons; a dialog keeps its keys');

  // 24. Looks (spec #178, part C).
  ab('press', 'Escape');
  evalJs(`whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(7000, 7000), true`);
  // Every control on the board: the design system's small size, one height.
  const smallH = evalJs(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pana-control-height-sm'))`);
  assert.equal(smallH, 32);
  const controls = '.board-toolbar button, .board-undo button, .board-zoom button, .board-vote-button, .board-top button';
  const heights = JSON.parse(evalJs(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(controls)})].filter(b => b.offsetParent).map(b => [b.getAttribute('aria-label') || b.textContent.trim(), b.getBoundingClientRect().height]))`));
  assert.ok(heights.length >= 10, 'the board\'s controls are there');
  for (const [name, hgt] of heights) assert.equal(hgt, smallH, `${name} is the small size`);
  // A text box: type, then change its size from the formatting bar.
  evalJs(`${q('button[aria-label="Text"]')}.click(), true`);
  evalJs(pressAt(6900, 6900));
  await until(`${q('.board-editor')} && ${q('.board-format [data-choice="size"]')}`);
  typeIn('Size me');
  const fmtChoice = '.board-format [data-choice="size"]';
  assert.equal(evalJs(`${q(fmtChoice + ' [aria-pressed="true"]')}.getAttribute('aria-label')`), 'Medium');
  assert.equal(evalJs(`${q(fmtChoice)}.previousElementSibling.matches('hr.pana-hr--vertical')`), true, 'a divider before the size');
  // The format bar's buttons are the small size too.
  assert.equal(evalJs(`[...document.querySelectorAll('.board-format button')].filter(b => b.offsetParent).every(b => b.getBoundingClientRect().height === ${smallH})`), true);
  const sizeBox = `whiteboardDebug.elements().find(e => e.type === 'text' && e.text.s === 'Size me')`;
  noToasts();
  ab('click', `${fmtChoice} button[aria-label="Large"]`);
  await until(`${sizeBox}?.size === 'large' && !whiteboardDebug.busy()`);
  assert.equal(evalJs(`!!${q('.board-editor')} && document.activeElement === ${q('.board-editor')}`), true, 'still typing');
  assert.equal(evalJs(`${q(fmtChoice + ' [aria-pressed="true"]')}.getAttribute('aria-label')`), 'Large');
  // The pointer leaves the button, so its Tooltip (which takes the first Escape) hides.
  ab('hover', '.board-name');
  await until(`![...document.querySelectorAll('.pana-tooltip')].some(p => p.matches(':popover-open'))`, 5000);
  await closeEditor();
  await until(`${sizeBox}?.size === 'large' && !whiteboardDebug.busy()`);
  // The size is one undo step, apart from the typing: the text stays.
  evalJs(`${q('.board-area')}.focus(), true`);
  ab('press', 'Control+z');
  await until(`whiteboardDebug.elements().find(e => e.type === 'text' && e.text.s === 'Size me')?.size === 'medium'`);
  ab('press', 'Control+Shift+z');
  await until(`whiteboardDebug.elements().find(e => e.type === 'text' && e.text.s === 'Size me')?.size === 'large' && !whiteboardDebug.busy()`);
  // A sticky's formatting bar has no size.
  evalJs(key('s'));
  evalJs(pressAt(7300, 6900));
  await until(`${q('.board-editor')} && ${q('.board-format')}`);
  assert.equal(evalJs(`!!${q('.board-format [data-choice]')}`), false, 'no size for a sticky');
  typeIn('No size');
  await closeEditor();
  // A selected text box, not being typed in, has no size in its options bar:
  // only "More" (10 Dec 2026). The size is in the formatting bar alone.
  const sized = `whiteboardDebug.elements().find(e => e.type === 'text' && e.text.s === 'Size me')`;
  evalJs(pressOn(sized));
  await until(`${q('.board-options')} && !${q('.board-options')}.hidden && whiteboardDebug.selection().length === 1 && whiteboardDebug.selection()[0] === ${sized}?.id`);
  assert.equal(evalJs(`!!${q('.board-options [data-choice]')}`), false, 'no size in the options bar of a selected text box');
  assert.equal(evalJs(`!!${q('.board-options button[aria-label="More"]')}`), true, 'More stays');
  evalJs(key('Escape'));
  // An arrow's style: Straight pressed, then Elbow with the keyboard.
  evalJs(`${q('button[aria-label="Arrow"]')}.click(), true`);
  evalJs(drag(6900, 7300, 7300, 7400));
  await until(`whiteboardDebug.elements().find(e => e.type === 'arrow' && e.id === whiteboardDebug.selection()[0]) && ${q('.board-options [data-choice="style"]')} && !${q('.board-options')}.hidden`);
  const newArrow = `whiteboardDebug.elements().find(e => e.id === ${JSON.stringify(evalJs('whiteboardDebug.selection()[0]'))})`;
  assert.equal(evalJs(`${q('.board-options .pana-segmented')}`), null, 'no SegmentedControl on the board');
  assert.equal(evalJs(`${q('.board-options [data-choice="style"]')}.getAttribute('role')`), 'group');
  assert.equal(evalJs(`${q('.board-options [data-choice="style"] [aria-pressed="true"]')}.getAttribute('aria-label')`), 'Straight');
  // Only the active tool has the accent fill: a pressed choice is quieter.
  const bg = (sel) => `getComputedStyle(${q(sel)}).backgroundColor`;
  assert.notEqual(evalJs(bg('.board-options [data-choice="style"] [aria-pressed="true"]')), evalJs(bg('.board-toolbar [aria-pressed="true"]')));
  // The Tooltip names the choice.
  ab('hover', '.board-options [data-choice="style"] button[aria-label="Elbow"]');
  await until(`[...document.querySelectorAll('.pana-tooltip')].some(p => p.matches(':popover-open') && p.textContent.trim() === 'Elbow')`, 5000);
  evalJs(`${q('.board-options [data-choice="style"] [aria-pressed="true"]')}.focus(), true`);
  ab('press', 'ArrowRight');
  assert.equal(evalJs('document.activeElement.getAttribute("aria-label")'), 'Elbow', 'the arrow keys move along the group');
  ab('press', 'Space');
  await until(`${newArrow}.style === 'elbow' && !whiteboardDebug.busy()`);
  assert.equal(evalJs(`${q('.board-options [data-choice="style"] [aria-pressed="true"]')}.getAttribute('aria-label')`), 'Elbow');
  evalJs(key('Escape'));
  console.log('ok flow 24: small controls at one height, text size from the formatting bar in one undo step and not in the options bar, pressed icon buttons for arrow style with the keyboard');
  console.log('flows: all passed');
} finally {
  try { ab('close'); } catch { /* already closed */ }
  if (used2) { try { ab2('close'); } catch { /* already closed */ } }
  server?.kill();
  rmSync(data, { recursive: true, force: true });
}
