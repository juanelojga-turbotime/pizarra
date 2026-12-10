// Browser flow for board cards 1/6 (issue #115; whiteboard-frontend.md,
// section 22, flow 12), driven by agent-browser against dev/server.py:
//   1. The admin: a board with four other Members shows three avatars and
//      "+1"; the card label names them; a board shared with nobody shows no row.
//   2. A viewer: the row leaves them out; a click on an avatar opens the board.
//   3. On a phone the row shows too.
//   4. Thumbnails (issue #117): a board with no picture shows the placeholder;
//      the admin uses "Refresh thumbnail" and the card shows the picture; a
//      Viewer then sees the same picture on their list; the phone shows it
//      and has no menu; an emptied board's Refresh brings the placeholder back.
//   5. Redraw on leave (issue #118): a Viewer, and an Editor who only looks,
//      leave the board and nothing is drawn; an Editor adds a sticky, goes back
//      with "All boards", and the card shows the picture; the browser's back
//      button after another change redraws it again.
//   6. Card details (issue #172): one "Shared with …" tooltip on the avatar
//      row, in English, Spanish and Portuguese; the avatars in the person's
//      colour; the More button as tall as "New board"; no shadow at rest,
//      light and dark.
//   7. The grid (issue #174): 3, 2 and 1 cards per row as the width shrinks;
//      a long name ends in "…" with its full text as the hover title; an
//      empty board says "Empty board"; no card says "Hosted by"; in English,
//      Spanish and Portuguese, light and dark, on a computer and a phone.
//   8. The list heals itself (issue #175): a board Pana built from chat
//      (server-side placement) has no picture; an Editor opens the list, the
//      card shows a Skeleton, then the new 480 px picture, and the host has it.
//   node tests/e2e/cards.mjs
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const port = 9000 + Math.floor(Math.random() * 100);
const session = `whiteboard-cards-${process.pid}`;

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
const data = mkdtempSync(path.join(tmpdir(), 'whiteboard-cards-'));
try {
  server = spawn('python3', [path.join(repo, 'dev/server.py'), '--port', String(port), '--data', data], { stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (b) => { if (String(b).includes('dev server')) resolve(); });
    server.on('exit', (code) => reject(new Error(`dev server exited ${code}`)));
  });
  const base = `http://127.0.0.1:${port}/tricks/com.turbo.pizarra/`;

  async function as(who, kind, name, body = {}) {
    const url = `${base}_api/${kind === 'event' ? 'events' : 'queries'}/${name}`;
    const res = kind === 'event'
      ? await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Dev-As': who }, body: JSON.stringify(body) })
      : await fetch(`${url}?${new URLSearchParams(body)}`, { headers: { 'X-Dev-As': who } });
    const reply = await res.json();
    assert.ok(reply.ok, `${name}: ${JSON.stringify(reply)}`);
    return reply;
  }
  const emails = ['mia@example.com', 'ana@example.com', 'ben@example.com', 'eve@example.com'];
  for (const who of ['admin', ...emails]) await as(who, 'query', 'list_boards');
  const people = (await as('admin', 'query', 'list_people')).people;
  const id = (email) => people.find((p) => p.email === email).id;
  const nameOf = (email) => people.find((p) => p.email === email).display_name;
  const [mia, ana, ben, eve] = emails.map(nameOf);
  const team = (await as('admin', 'event', 'create_group', { name: 'Team' })).group.id;
  const board = (await as('admin', 'event', 'create_board', { name: 'Retro', group_id: team })).board.id;
  await as('admin', 'event', 'create_board', { name: 'Alone', group_id: team });
  for (const [email, role] of [['mia@example.com', 'editor'], ['ana@example.com', 'editor'], ['ben@example.com', 'viewer'], ['eve@example.com', 'viewer']]) {
    await as('admin', 'event', 'set_member', { board_id: board, person_id: id(email), role });
  }
  const avatars = (name) => `[...${card(name)}.querySelectorAll('.list-card__members .pana-avatar')].map(a => a.textContent).join('')`;
  const more = (name) => `${card(name)}.querySelector('.list-card__members .pana-avatar-group__more')?.textContent || ''`;
  const label = (name) => `${card(name)}.querySelector('.pana-card__target').getAttribute('aria-label')`;
  const editors = [ana, mia].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  const viewers = [ben, eve].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  const initials = (names) => names.map((n) => n.trim()[0].toUpperCase()).join('');

  // 1. The admin: four other Members, so three avatars and "+1".
  ab('open', `${base}?as=admin`);
  await until(`${listReady} && ${card('Retro')}`);
  assert.equal(evalJs(avatars('Retro')), initials([...editors, viewers[0]]));
  assert.equal(evalJs(more('Retro')), '+1');
  assert.equal(evalJs(label('Retro')), `Retro, shared with ${editors.join(', ')}, ${viewers[0]} and 1 more`);
  assert.equal(evalJs(`${card('Retro')}.querySelectorAll('.list-card__members [tabindex]').length`), 0, 'avatars take no Tab stop');
  assert.equal(evalJs(`!!${card('Alone')}.querySelector('.list-card__members')`), false, 'shared with nobody: no row');
  assert.equal(evalJs(`${card('Alone')}.querySelector('.pana-card__target').getAttribute('aria-label')`), 'Alone');
  console.log('ok 1: four other Members show as three avatars and "+1"; the card label names them');

  // 2. Ben, a viewer: the others, without him, and a click on an avatar opens the board.
  ab('open', `${base}?as=ben@example.com`);
  await until(`${listReady} && ${card('Retro')}`);
  assert.equal(evalJs(avatars('Retro')), initials([...editors, eve]));
  assert.equal(evalJs(more('Retro')), '');
  evalJs(`${card('Retro')}.querySelector('.list-card__members .pana-avatar').click(), true`);
  await until(`${boardReady} && ${q('.board-name')}.textContent === 'Retro'`);
  console.log('ok 2: the row leaves the caller out; a click on an avatar opens the board');

  // 3. On a phone the row shows too.
  ab('set', 'viewport', '390', '844');
  ab('open', `${base}?as=admin&phone=1`);
  await until(`${listReady} && ${card('Retro')}`);
  assert.equal(evalJs(more('Retro')), '+1');
  ab('set', 'viewport', '1280', '800');
  console.log('ok 3: the phone list shows the Member row');

  // 4. Thumbnails: Refresh from the card menu, then a second person sees it.
  const sticky = (id, x, color) => ({ op: 'create', el: { id, type: 'sticky', x, y: 0, w: 200, h: 200, z: x ? 'a1' : 'a0',
    locked: false, color, wide: false, text: { s: 'Idea', marks: [] }, show_author: true } });
  await as('admin', 'event', 'sync', { board_id: board, since_version: 0, presence: '',
    changes: JSON.stringify([sticky('stickyAAAAAAAAAAAAAA', 0, 'yellow'), sticky('stickyBBBBBBBBBBBBBB', 260, 'blue')]) });
  const tile = (name) => `${card(name)}.querySelector('.list-card__thumb')`;
  const img = (name) => `${tile(name)}.querySelector('img.list-card__thumb-img')`;
  const placeholder = (name) => `${tile(name)}.querySelector('svg')`;
  // Every card's menu sits in <body>: take the item of the one that is open.
  const refreshItem = `[...document.querySelectorAll('[role=menuitem]')].find(e => e.textContent.trim() === 'Refresh thumbnail' && e.getClientRects().length)`;
  // A Viewer's list never draws (issue #175): Retro keeps the placeholder.
  ab('open', `${base}?as=ben@example.com`);
  await until(`${listReady} && ${card('Retro')} && ${placeholder('Retro')}`);
  await sleep(1000);
  assert.equal(evalJs(`!!${img('Retro')}`), false, 'no picture yet');
  assert.equal((await as('admin', 'query', 'list_boards')).boards.find((b) => b.name === 'Retro').thumb_version, null,
    "a Viewer's list draws nothing");
  // The admin's list heals it, and Refresh thumbnail still draws it by hand.
  ab('open', `${base}?as=admin`);
  await until(`${listReady} && ${card('Retro')} && ${img('Retro')} && ${img('Retro')}.complete && ${img('Retro')}.naturalWidth === 480`);
  evalJs(`(window.cardBefore = ${card('Retro')}, true)`);
  evalJs(`${card('Retro')}.querySelector('.list-more').click(), true`);
  await until(refreshItem);
  evalJs(`${refreshItem}.click(), true`);
  await until(`${card('Retro')} && ${card('Retro')} !== window.cardBefore`); // the list again, after the save
  await until(`${listReady} && ${img('Retro')} && ${img('Retro')}.complete && ${img('Retro')}.naturalWidth === 480`);
  const src = evalJs(`${img('Retro')}.getAttribute('src')`);
  assert.match(src, /^data:image\/(webp|jpeg);base64,/);
  const listed = await as('admin', 'query', 'list_boards');
  assert.ok(listed.boards.find((b) => b.name === 'Retro').thumb_version > 0, 'thumb_version on the list');
  console.log('ok 4a: a Viewer draws nothing; the admin\'s list and Refresh thumbnail draw the board at 480 px');

  ab('open', `${base}?as=ben@example.com`);
  await until(`${listReady} && ${card('Retro')} && ${img('Retro')} && ${img('Retro')}.naturalWidth === 480`);
  assert.equal(evalJs(`${img('Retro')}.getAttribute('src')`), src, 'the Viewer sees the same picture');
  assert.equal(evalJs(`!!${card('Retro')}.querySelector('.list-more')`), false, 'a Viewer has no Refresh');
  console.log('ok 4b: a second person sees the picture on their list');

  ab('set', 'viewport', '390', '844');
  ab('open', `${base}?as=admin&phone=1`);
  await until(`${listReady} && ${card('Retro')} && ${img('Retro')}`);
  assert.equal(evalJs(`!!${q('.list-more')}`), false, 'no card menu on a phone');
  ab('set', 'viewport', '1280', '800');
  console.log('ok 4c: the phone shows the tile and never refreshes');

  const now = (await as('admin', 'query', 'get_board', { board_id: board, cursor: '' })).as_of;
  await as('admin', 'event', 'sync', { board_id: board, since_version: now, presence: '',
    changes: JSON.stringify([{ op: 'delete', id: 'stickyAAAAAAAAAAAAAA' }, { op: 'delete', id: 'stickyBBBBBBBBBBBBBB' }]) });
  ab('open', `${base}?as=admin`);
  await until(`${listReady} && ${card('Retro')} && ${img('Retro')}`);
  evalJs(`${card('Retro')}.querySelector('.list-more').click(), true`);
  await until(refreshItem);
  evalJs(`${refreshItem}.click(), true`);
  await until(`!${img('Retro')} && ${placeholder('Retro')}`);
  assert.equal((await as('admin', 'query', 'list_boards')).boards.find((b) => b.name === 'Retro').thumb_version, null);
  console.log('ok 4d: Refresh on an emptied board clears the picture');

  // 5. Redraw when an Editor leaves a board they changed (issue #118).
  const thumbOf = async () => (await as('admin', 'query', 'list_boards')).boards.find((b) => b.name === 'Retro').thumb_version;
  const ready = `${boardReady} && window.whiteboardDebug && whiteboardDebug.version() !== null`;
  const allBoards = async () => {
    click('.board-menu');
    await until(byText('[role=menuitem]', 'All boards'));
    evalJs(`${byText('[role=menuitem]', 'All boards')}.click(), true`);
    await until(`${listReady} && ${card('Retro')}`);
  };
  // Open the board from the list, in the same page, as a person does.
  const openRetro = async (who) => {
    if (who) ab('open', `${base}?as=${who}`);
    await until(`${listReady} && ${card('Retro')}`);
    evalJs(`${card('Retro')}.querySelector('.pana-card__target').click(), true`);
    await until(ready);
  };
  for (const who of ['ben@example.com', 'mia@example.com']) {
    await openRetro(who);
    assert.equal(evalJs('whiteboardDebug.thumb().changed'), false);
    await allBoards();
    await sleep(500);
    assert.equal(await thumbOf(), null, `${who} only looked: no picture`);
  }
  console.log('ok 5a: a Viewer, and an Editor who only looked, draw nothing');

  await openRetro('mia@example.com');
  const pressAt = (bx, by) => `(() => {
    const cam = whiteboardDebug.camera(); const o = document.querySelector('.board-overlay'); const r = o.getBoundingClientRect();
    const x = r.left + (${bx} - cam.x) * cam.zoom, y = r.top + (${by} - cam.y) * cam.zoom;
    for (const type of ['pointerdown', 'pointerup']) o.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, buttons: type === 'pointerdown' ? 1 : 0, isPrimary: true }));
    return true; })()`;
  const addSticky = async (bx, text) => {
    evalJs(`${q('button[aria-label="Sticky note"]')}.click(), true`);
    evalJs(pressAt(bx, 0));
    await until(q('.board-editor'));
    evalJs(`(document.querySelector('.board-editor').focus(), document.execCommand('insertText', false, ${JSON.stringify(text)}), true)`);
    evalJs(`document.querySelector('.board-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
    await until(`!${q('.board-editor')} && !whiteboardDebug.busy() && whiteboardDebug.elements().some(e => e.text && e.text.s === ${JSON.stringify(text)} && e.version > 0)`);
  };
  await addSticky(0, 'Mia idea');
  assert.equal(evalJs('whiteboardDebug.thumb().changed && whiteboardDebug.thumb().idle'), true, 'changed, idle timer running');
  await allBoards();
  await until(`${img('Retro')} && ${img('Retro')}.complete && ${img('Retro')}.naturalWidth === 480`);
  assert.match(evalJs(`${img('Retro')}.getAttribute('src')`), /^data:image\/(webp|jpeg);base64,/);
  const first = await thumbOf();
  assert.ok(first > 0, 'the host has the picture');
  console.log('ok 5b: an Editor changes a board, goes back with All boards, and the card shows the picture');

  await openRetro();
  await addSticky(260, 'Second');
  ab('back');
  await until(`${listReady} && ${card('Retro')}`);
  const end = Date.now() + 10000;
  while ((await thumbOf()) <= first && Date.now() < end) await sleep(250);
  assert.ok((await thumbOf()) > first, 'the back button redrew it');
  await until(`${img('Retro')} && ${img('Retro')}.naturalWidth === 480`);
  console.log("ok 5c: the browser's back button redraws the picture too");

  // 6. Card details (issue #172).
  const rowTip = (name) => `(() => { const g = ${card(name)}.querySelector('.list-card__members');
    return document.getElementById(g.getAttribute('aria-describedby').split(' ').pop()).textContent; })()`;
  const names = [...editors, viewers[0]].join(', ');
  for (const [lang, theme, words, more] of [['en', 'light', 'Shared with', 'and 1 more'], ['es', 'dark', 'Compartido con', 'y 1 más'],
    ['pt', 'light', 'Compartilhado com', 'e mais 1']]) {
    await as('admin', 'event', 'set_language', { lang });
    evalJs(`localStorage.removeItem('whiteboard.lang.v1'), true`); // the cached language would win until the next open
    ab('open', `${base}?as=admin&theme=${theme}`);
    await until(`${listReady} && ${card('Retro')} && document.documentElement.lang === ${JSON.stringify(lang)}`);
    assert.equal(evalJs(rowTip('Retro')), `${words} ${names} ${more}`, `${lang}: the row's tooltip`);
    assert.equal(evalJs(`${card('Retro')}.querySelectorAll('.list-card__members [aria-describedby]').length`), 0, 'no tooltip per avatar');
    assert.equal(evalJs(`getComputedStyle(${card('Retro')}.querySelector('.list-card__members .pana-avatar')).backgroundImage.includes('rgb(')`), true,
      `${theme}: the person's colour, not the neutral grey`);
    assert.equal(evalJs(`getComputedStyle(${card('Retro')}.querySelector('.list-card__members .pana-avatar')).color`), 'rgb(255, 255, 255)');
    assert.equal(evalJs(`getComputedStyle(${card('Retro')}).boxShadow`), 'none', `${theme}: no shadow at rest`);
    assert.equal(evalJs(`${q('.list-actions .list-more')}.getBoundingClientRect().height === ${newButton}.getBoundingClientRect().height`), true,
      'More is as tall as New board');
  }
  await as('admin', 'event', 'set_language', { lang: '' });
  evalJs(`localStorage.removeItem('whiteboard.lang.v1'), true`);
  console.log('ok 6: one "Shared with" tooltip on the row, people colours, equal button heights, no shadow at rest');

  // 7. The grid (issue #174).
  const long = 'A very long board name that never fits on one line of a Board card in the grid';
  await as('admin', 'event', 'create_board', { name: long, group_id: team });
  const perRow = `getComputedStyle(${q('.list-cards')}).gridTemplateColumns.split(' ').length`;
  const cut = (name) => `(() => { const e = ${card(name)}.querySelector('.list-card__title');
    return e.scrollWidth > e.clientWidth && getComputedStyle(e).textOverflow === 'ellipsis' && e.title === ${JSON.stringify(name)}; })()`;
  const placeholderWords = (name) => `${card(name)}.querySelector('.list-card__placeholder-text')?.textContent || ''`;
  const hosted = `/Hosted by|Alojado por|Hospedado por|hosted by/.test(document.body.innerText)`;
  for (const [lang, theme, empty, edited] of [['en', 'dark', 'Empty board', 'Edited'], ['es', 'light', 'Tablero vacío', 'Editado'],
    ['pt', 'dark', 'Quadro vazio', 'Editado']]) {
    await as('admin', 'event', 'set_language', { lang });
    evalJs(`localStorage.removeItem('whiteboard.lang.v1'), true`);
    for (const [width, height, phone, cols] of [[1280, 800, false, 3], [800, 900, false, 2], [390, 844, true, 1]]) {
      ab('set', 'viewport', String(width), String(height));
      ab('open', `${base}?as=admin&theme=${theme}${phone ? '&phone=1' : ''}`);
      await until(`${listReady} && ${card('Alone')} && document.documentElement.lang === ${JSON.stringify(lang)}`);
      const where = `${lang} ${theme} ${width}px`;
      assert.equal(evalJs(perRow), cols, `${where}: ${cols} per row`);
      assert.equal(evalJs(cut(long)), true, `${where}: the long name ends in "…", full text on hover`);
      assert.equal(evalJs(`${card(long)}.querySelector('.pana-card__target').getAttribute('aria-label')`), long, 'the label keeps the full name');
      assert.equal(evalJs(placeholderWords('Alone')), empty, `${where}: an empty board says so`);
      assert.equal(evalJs(placeholderWords(long)), empty);
      assert.equal(evalJs(placeholderWords('Retro')), '', 'a board with Elements: no "Empty board"');
      assert.equal(evalJs(`${card('Alone')}.querySelector('.list-card__meta').textContent.startsWith(${JSON.stringify(edited)})`), true);
      assert.equal(evalJs(hosted), false, `${where}: no "Hosted by"`);
      assert.equal(evalJs(`!!${card('Alone')}.querySelector('.list-more')`), !phone, phone ? 'no menu on a phone' : 'the menu on the name line');
      if (!phone) {
        assert.equal(evalJs(`${card('Alone')}.querySelector('.list-card__top .list-more') !== null`), true);
      }
    }
  }
  ab('set', 'viewport', '1280', '800');
  await as('admin', 'event', 'set_language', { lang: '' });
  evalJs(`localStorage.removeItem('whiteboard.lang.v1'), true`);
  console.log('ok 7: the grid at 3, 2 and 1 per row; "…" on a long name; "Empty board"; no "Hosted by"; three languages, light and dark, computer and phone');
  // 8. A board Pana built from chat gets its picture when an Editor opens the list (issue #175).
  const built = (await as('admin', 'event', 'create_board', { name: 'From Pana', group_id: team })).board.id;
  await as('admin', 'event', 'set_member', { board_id: built, person_id: id('mia@example.com'), role: 'editor' });
  await as('admin', 'event', 'sync', { board_id: built, since_version: 0, presence: '',
    changes: JSON.stringify([{ op: 'create', via: 'pana', el: { type: 'sticky', text: { s: 'Goal' } } },
      { op: 'create', via: 'pana', el: { type: 'rect', text: { s: 'Step' } } }]) });
  const fromPana = async () => (await as('admin', 'query', 'list_boards')).boards.find((b) => b.name === 'From Pana');
  assert.equal((await fromPana()).thumb_version, null, 'Pana never draws a picture');
  // Mia opens Retro by its link (no list first). Going back shows the list in
  // the same page (popstate, as the back button inside the app does), so a
  // watcher set now sees the Skeleton on the healing card.
  ab('open', `${base}?as=mia@example.com&board=${board}`);
  await until(ready);
  assert.equal((await fromPana()).thumb_version, null, 'no list yet, so no picture yet');
  evalJs(`(() => { window.sawHeal = false; new MutationObserver(() => {
    const c = ${card('From Pana')};
    if (c && c.querySelector('.list-card__thumb .list-card__thumb-skeleton')) window.sawHeal = true;
  }).observe(document.body, { childList: true, subtree: true }); return true; })()`);
  evalJs(`(history.pushState({}, '', '?as=mia@example.com'), dispatchEvent(new PopStateEvent('popstate', { state: {} })), true)`);
  await until(`${listReady} && ${card('From Pana')}`);
  await until(`${img('From Pana')} && ${img('From Pana')}.complete && ${img('From Pana')}.naturalWidth === 480`);
  assert.equal(evalJs('window.sawHeal'), true, 'a Skeleton while it redrew');
  const healed = await fromPana();
  assert.equal(healed.thumb_version, healed.board_version, 'the host has the picture of the latest Board version');
  console.log('ok 8: a board Pana built from chat gets its picture when an Editor opens the list');
  console.log('cards: all passed');
} finally {
  try { ab('close'); } catch { /* already closed */ }
  server?.kill();
  rmSync(data, { recursive: true, force: true });
}
