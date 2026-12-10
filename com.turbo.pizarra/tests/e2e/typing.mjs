// Two people on one sticky, and live typing (spec #178, part A;
// whiteboard-frontend.md, section 22), driven by agent-browser against
// dev/server.py, with Ana and Mia in two browser sessions:
//   1. Ana opens a sticky and types: Mia sees who holds it, is told who has it
//      when she presses on it, and can neither select it nor open it.
//   2. What Mia watches Ana type only grows, a letter at a time, with no
//      letters removed and added again, and she sees it before Ana closes.
//   3. Both press on a sticky in the same moment and start typing: one keeps
//      it, the other's selection and typing are dropped, they are told who has
//      it, and only the keeper's words stay.
// The people and the board are made through the API, as cards.mjs does.
//   node tests/e2e/typing.mjs
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const port = 9100 + Math.floor(Math.random() * 100);
const sessionA = `whiteboard-typing-a-${process.pid}`;
const sessionM = `whiteboard-typing-m-${process.pid}`;

const abIn = (name, ...args) => execFileSync('agent-browser', ['--session', name, ...args], { encoding: 'utf8', timeout: 120000 }).trim();
const ana = (...args) => abIn(sessionA, ...args);
const mia = (...args) => abIn(sessionM, ...args);
function evalIn(run, js) {
  const out = run('eval', js);
  try { return JSON.parse(out); } catch { return out.replace(/^"|"$/g, ''); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(run, js, ms = 20000) {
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

const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
const boardReady = `${q('.board-loading')}.hidden && window.whiteboardDebug && whiteboardDebug.version() !== null`;
const byId = (id) => `whiteboardDebug.elements().find(e => e.id === ${JSON.stringify(id)})`;
const stickyWith = (text) => `whiteboardDebug.elements().find(e => e.text && e.text.s === ${JSON.stringify(text)})`;
// The canvas is opaque: press on an element by dispatching pointer events at
// its centre on screen, as a person's click does.
const atCentre = (elJs, body) => `(() => {
  const el = ${elJs}; if (!el) return false;
  const cam = whiteboardDebug.camera(); const o = document.querySelector('.board-overlay'); const r = o.getBoundingClientRect();
  const x = r.left + (el.x + el.w / 2 - cam.x) * cam.zoom, y = r.top + (el.y + el.h / 2 - cam.y) * cam.zoom;
  ${body}; return true; })()`;
const pressOn = (elJs) => atCentre(elJs, `for (const type of ['pointerdown', 'pointerup']) o.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, buttons: type === 'pointerdown' ? 1 : 0, isPrimary: true }))`);
const dblOn = (elJs) => atCentre(elJs, `o.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: x, clientY: y }))`);
const pressAt = (bx, by) => `(() => {
  const cam = whiteboardDebug.camera(); const o = document.querySelector('.board-overlay'); const r = o.getBoundingClientRect();
  const x = r.left + (${bx} - cam.x) * cam.zoom, y = r.top + (${by} - cam.y) * cam.zoom;
  for (const type of ['pointerdown', 'pointerup']) o.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, buttons: type === 'pointerdown' ? 1 : 0, isPrimary: true }));
  return true; })()`;
const key = (k) => `(document.querySelector('.board-area').focus(), document.querySelector('.board-area').dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true })), true)`;
const typeIn = (run, text) => evalIn(run, `(document.querySelector('.board-editor').focus(), document.execCommand('insertText', false, ${JSON.stringify(text)}), true)`);
const escEditor = (run) => evalIn(run, `document.querySelector('.board-editor')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })), true`);
const closeEditor = async (run) => { escEditor(run); await until(run, `!${q('.board-editor')} && !whiteboardDebug.busy()`); };
const toastSeen = (run, text) => until(run, `[...document.querySelectorAll('.pana-toast')].some(t => t.textContent.includes(${JSON.stringify(text)}))`, 8000);
const clearToasts = (run) => evalIn(run, `document.querySelectorAll('.pana-toast').forEach(t => t.remove()), true`);

let server;
const data = mkdtempSync(path.join(tmpdir(), 'whiteboard-typing-'));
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
  const emails = { ana: 'ana@example.com', mia: 'mia@example.com' };
  for (const who of ['admin', ...Object.values(emails)]) await as(who, 'query', 'list_boards');
  const people = (await as('admin', 'query', 'list_people')).people;
  const person = (email) => people.find((p) => p.email === email);
  const team = (await as('admin', 'event', 'create_group', { name: 'Team' })).group.id;
  const boardId = (await as('admin', 'event', 'create_board', { name: 'Typing', group_id: team })).board.id;
  for (const email of Object.values(emails)) {
    await as('admin', 'event', 'set_member', { board_id: boardId, person_id: person(email).id, role: 'editor' });
  }
  const anaName = person(emails.ana).display_name;
  const miaName = person(emails.mia).display_name;

  for (const [run, email] of [[ana, emails.ana], [mia, emails.mia]]) {
    run('open', `${base}?as=${email}&board=${boardId}`);
    await until(run, boardReady);
    evalIn(run, `document.querySelectorAll('.board-tip button').forEach(b => b.textContent.trim() === 'Got it' && b.click()), whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(0, 0), true`);
  }
  // Two stickies side by side, placed by Ana.
  for (const [x, text] of [[0, 'Hold'], [400, 'Race']]) {
    evalIn(ana, `${q('button[aria-label="Sticky note"]')}.click(), true`);
    evalIn(ana, pressAt(x, 0));
    await until(ana, q('.board-editor'));
    typeIn(ana, text);
    await closeEditor(ana);
  }
  await until(ana, `${stickyWith('Hold')}?.version > 0 && ${stickyWith('Race')}?.version > 0 && !whiteboardDebug.busy()`);
  await until(mia, `${stickyWith('Hold')} && ${stickyWith('Race')}`, 5000);
  for (const run of [ana, mia]) evalIn(run, `${q('button[aria-label="Select"]')}.click(), true`);
  evalIn(ana, key('Escape')); // the last sticky stays selected after its editor closes
  await until(ana, `whiteboardDebug.selection().length === 0`);
  await until(mia, `Object.keys(whiteboardDebug.held()).length === 0`, 8000);

  // 1. Ana opens "Hold" and types. Mia is told who has it, and can neither
  //    select it nor open it.
  const holdId = evalIn(ana, `${stickyWith('Hold')}.id`);
  evalIn(ana, pressOn(byId(holdId)));
  evalIn(ana, dblOn(byId(holdId)));
  await until(ana, `${q('.board-editor')} && whiteboardDebug.editing() === ${JSON.stringify(holdId)}`);
  await until(mia, `whiteboardDebug.held()[${JSON.stringify(holdId)}] === ${JSON.stringify(anaName)}`, 5000);
  // Every value of the text Mia is shown, recorded in her page every 50 ms.
  evalIn(mia, `(() => { window.__seen = [];
    window.__watch = setInterval(() => { const e = ${byId(holdId)}; const s = e ? e.text.s : null;
      if (window.__seen[window.__seen.length - 1] !== s) window.__seen.push(s); }, 50); return true; })()`);
  clearToasts(mia);
  evalIn(mia, pressOn(byId(holdId)));
  evalIn(mia, dblOn(byId(holdId)));
  await toastSeen(mia, `${anaName} has this selected.`);
  assert.equal(evalIn(mia, `whiteboardDebug.selection().includes(${JSON.stringify(holdId)})`), false, 'Mia could not select it');
  assert.equal(evalIn(mia, `!!${q('.board-editor')}`), false, 'Mia could not open it');
  console.log('ok 1: Mia cannot select or open the sticky Ana types in, and is told who has it');

  // 2. Ana types a sentence a letter at a time, about as fast as a person.
  const sentence = ' on to the next idea, please';
  for (const ch of sentence) { typeIn(ana, ch); await sleep(90); }
  const full = `Hold${sentence}`;
  await until(mia, `${byId(holdId)}.text.s.length > 4`, 5000);
  const before = evalIn(mia, `${byId(holdId)}.text.s`);
  await sleep(1500);
  await closeEditor(ana);
  await until(mia, `${byId(holdId)}.text.s === ${JSON.stringify(full)}`, 5000);
  await sleep(300);
  const seen = evalIn(mia, `(clearInterval(window.__watch), window.__seen)`);
  for (let i = 1; i < seen.length; i++) {
    assert.ok(seen[i].startsWith(seen[i - 1]), `the watched text only grows: ${JSON.stringify(seen[i - 1])} then ${JSON.stringify(seen[i])}`);
  }
  assert.equal(seen[seen.length - 1], full);
  assert.ok(seen.length > 2 && before.length > 4, `Mia saw the text while Ana typed: ${JSON.stringify(seen)}`);
  evalIn(ana, key('Escape'));
  await until(mia, `Object.keys(whiteboardDebug.held()).length === 0`, 8000);
  console.log(`ok 2: the watched text only grew, in ${seen.length} steps: ${JSON.stringify(seen)}`);

  // 3. Both press on "Race" at the same moment and start typing.
  const raceId = evalIn(ana, `${stickyWith('Race')}.id`);
  for (const run of [ana, mia]) clearToasts(run);
  const at = Date.now() + 1500;
  for (const [run, word] of [[ana, ' Ana'], [mia, ' Mia']]) {
    evalIn(run, `(setTimeout(() => { ${pressOn(byId(raceId))}; ${dblOn(byId(raceId))};
      const ed = document.querySelector('.board-editor'); if (ed) { ed.focus(); document.execCommand('insertText', false, ${JSON.stringify(word)}); } }, ${at} - Date.now()), true)`);
  }
  await sleep(at - Date.now() + 4000);
  const keeps = (run) => evalIn(run, `whiteboardDebug.selection().includes(${JSON.stringify(raceId)})`);
  const kept = [keeps(ana), keeps(mia)];
  assert.equal(kept.filter(Boolean).length, 1, `exactly one keeps the sticky: Ana ${kept[0]}, Mia ${kept[1]}`);
  const [winner, loser, winName, winWord] = kept[0] ? [ana, mia, anaName, ' Ana'] : [mia, ana, miaName, ' Mia'];
  await toastSeen(loser, `${winName} has this selected.`);
  assert.equal(evalIn(loser, `whiteboardDebug.editing() === ${JSON.stringify(raceId)}`), false, 'the other one is not typing in it');
  await closeEditor(winner);
  const raced = `Race${winWord}`;
  await until(winner, `${byId(raceId)}.text.s === ${JSON.stringify(raced)}`, 5000);
  await until(loser, `${byId(raceId)}.text.s === ${JSON.stringify(raced)} && !whiteboardDebug.busy()`, 8000);
  await sleep(2000);
  for (const run of [winner, loser]) assert.equal(evalIn(run, `${byId(raceId)}.text.s`), raced, 'only the keeper\'s words stay');
  console.log(`ok 3: both took a sticky in the same second; ${kept[0] ? 'Ana' : 'Mia'} kept it, the other was told and their typing dropped`);
  console.log('typing: all passed');
} finally {
  for (const run of [ana, mia]) { try { run('close'); } catch { /* already closed */ } }
  server?.kill();
  rmSync(data, { recursive: true, force: true });
}
