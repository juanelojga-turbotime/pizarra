// Browser flow for canvas behaviour (issue #178, part B; whiteboard-frontend.md,
// section 22), driven by agent-browser against dev/server.py. Ana works on a
// board with Mia watching in a second session:
//   a. at 50%, 100% and 200% only the Quick-add plus of the side nearest the
//      pointer shows, on a sticky and on a rectangle, and only it takes a click;
//   b. on the plus, its preview shows the new element and the joining arrow,
//      and the plus gives way to it; a click on a shape's plus adds the same
//      shape joined by an arrow;
//   c. Alt-drag keeps the original in place and draws a see-through copy; Mia
//      sees nothing until the release, then one copy, which is the selection;
//      Undo removes it in one step; Escape cancels and nothing is created; an
//      arrow between two copied elements is copied too;
//   d. Alt + resize keeps a rectangle's and a section's centre, with and
//      without Shift; letting go of Alt goes back to the opposite edge.
// Its own file: flows.mjs stops at its flow 2 since Groups (step 15), so a
// flow at its end cannot run. People and the board are set up through the API,
// as cards.mjs does.
//   node tests/e2e/canvas.mjs
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const port = 9100 + Math.floor(Math.random() * 100);
const session = `whiteboard-canvas-${process.pid}`;
const session2 = `whiteboard-canvas2-${process.pid}`;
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

let server;
const data = mkdtempSync(path.join(tmpdir(), 'whiteboard-canvas-'));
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
  for (const who of ['admin', 'ana@example.com', 'mia@example.com']) await as(who, 'query', 'list_boards');
  const people = (await as('admin', 'query', 'list_people')).people;
  const personId = (email) => people.find((p) => p.email === email).id;
  const team = (await as('admin', 'event', 'create_group', { name: 'Team' })).group.id;
  const boardId = (await as('admin', 'event', 'create_board', { name: 'Canvas', group_id: team })).board.id;
  for (const email of ['ana@example.com', 'mia@example.com']) {
    await as('admin', 'event', 'set_member', { board_id: boardId, person_id: personId(email), role: 'editor' });
  }
  ab('set', 'viewport', '1280', '800');
  ab2('set', 'viewport', '1280', '800');
  const boardReady = `${q('.board-loading')}.hidden && window.whiteboardDebug && whiteboardDebug.version() !== null`;
  const overlayAt = `(() => { const o = document.querySelector('.board-overlay'); const r = o.getBoundingClientRect(); const cam = whiteboardDebug.camera();
    return { o, toClient: (bx, by) => [r.left + (bx - cam.x) * cam.zoom, r.top + (by - cam.y) * cam.zoom] }; })()`;
  const ptr = (type, x, y) => `o.dispatchEvent(new PointerEvent('${type}', { bubbles: true, clientX: ${x}, clientY: ${y}, pointerId: 1, button: 0, buttons: ${type === 'pointerdown' ? 1 : 0}, isPrimary: true }))`;
  const drag = (x0, y0, x1, y1) => `(() => { const { o, toClient } = ${overlayAt}; const [ax, ay] = toClient(${x0}, ${y0}); const [bx, by] = toClient(${x1}, ${y1});
    ${ptr('pointerdown', 'ax', 'ay')}; for (let k = 1; k <= 8; k++) { const x = ax + (bx - ax) * k / 8, y = ay + (by - ay) * k / 8; ${ptr('pointermove', 'x', 'y')}; }
    ${ptr('pointerup', 'bx', 'by')}; return true; })()`;
  const editorKey = (k, opts = {}) => evalJs(`document.querySelector('.board-editor').dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true, ...${JSON.stringify(opts)} })), true`);
  const closeEditor = async () => { editorKey('Escape'); await until(`!${q('.board-editor')} && !whiteboardDebug.busy()`); };

  ab('open', `${base}?as=ana@example.com&board=${boardId}`);
  await until(boardReady);
  ab2('open', `${base}?as=mia@example.com&board=${boardId}`);
  await untilIn(ab2, boardReady);
  evalJs(key('Escape'));
  // Pointer events with Alt and Shift, at board points.
  const ptrB = (type, bx, by, { alt = false, shift = false, buttons = null } = {}) => `(() => { const { o, toClient } = ${overlayAt}; const [x, y] = toClient(${bx}, ${by});
    o.dispatchEvent(new PointerEvent('${type}', { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, buttons: ${buttons === null ? (type === 'pointerdown' ? 1 : 0) : buttons}, isPrimary: true, altKey: ${alt}, shiftKey: ${shift} })); return true; })()`;
  const byId = (id) => `whiteboardDebug.elements().find(e => e.id === ${JSON.stringify(id)})`;
  const count = () => evalJs('whiteboardDebug.elements().length');
  // Whether the overlay canvas has anything drawn around board point (bx, by).
  const inkAt = (bx, by, r = 2) => evalJs(`(() => { const { o, toClient } = ${overlayAt}; const [x, y] = toClient(${bx}, ${by}); const b = o.getBoundingClientRect();
    const k = o.width / b.width; const d = o.getContext('2d').getImageData(Math.round((x - b.left - ${r}) * k), Math.round((y - b.top - ${r}) * k), Math.max(1, Math.round(${2 * r} * k)), Math.max(1, Math.round(${2 * r} * k))).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true; return false; })()`);
  const frame = () => sleep(120); // the overlay draws on the next animation frame
  const B = [-40000, -40000]; // an empty corner of the board
  evalJs(`whiteboardDebug.zoomTo(1), whiteboardDebug.lookAt(${B[0] + 200}, ${B[1] + 100}), true`);
  evalJs(`${q('button[aria-label="Sticky note"]')}.click(), true`);
  evalJs(pressAt(B[0], B[1]));
  await until(q('.board-editor'));
  await closeEditor();
  evalJs(`${q('button[aria-label="Select"]')}.click(), true`);
  evalJs(key('Escape'));
  const st = evalJs(`whiteboardDebug.elements().find(e => e.type === 'sticky' && e.x < ${B[0] + 1000} && e.y < ${B[1] + 1000}).id`);
  evalJs(key('r'));
  evalJs(pressAt(B[0] + 500, B[1]));
  await until(`whiteboardDebug.elements().some(e => e.type === 'rect' && e.x < ${B[0] + 1000} && e.y < ${B[1] + 1000})`);
  if (evalJs(`!!${q('.board-editor')}`)) await closeEditor();
  evalJs(`${q('button[aria-label="Select"]')}.click(), true`);
  evalJs(key('Escape'));
  await until('!whiteboardDebug.busy() && whiteboardDebug.selection().length === 0');
  const rc = evalJs(`whiteboardDebug.elements().find(e => e.type === 'rect' && e.x < ${B[0] + 1000} && e.y < ${B[1] + 1000}).id`);
  const plusAtB = (id, side) => `(() => { const el = ${byId(id)}; const z = whiteboardDebug.camera().zoom; const off = 20 + 6 / z; return {
    right: [el.x + el.w + off, el.y + el.h / 2], left: [el.x - off, el.y + el.h / 2],
    bottom: [el.x + el.w / 2, el.y + el.h + off], top: [el.x + el.w / 2, el.y - off] }[${JSON.stringify(side)}]; })()`;
  const SIDES = ['right', 'bottom', 'left', 'top'];
  for (const zoom of [0.5, 1, 2]) {
    for (const id of [st, rc]) {
      evalJs(`whiteboardDebug.zoomTo(${zoom}), (() => { const el = ${byId(id)}; whiteboardDebug.lookAt(el.x + el.w / 2, el.y + el.h / 2); })(), true`);
      await frame();
      for (const side of SIDES) {
        // a. In the band, a little outside the middle of one side: only its plus.
        const [ix, iy] = evalJs(`(() => { const el = ${byId(id)}; const z = whiteboardDebug.camera().zoom; const m = 8 / z; return {
          right: [el.x + el.w + m, el.y + el.h / 2 - 20 / z], left: [el.x - m, el.y + el.h / 2 + 20 / z],
          bottom: [el.x + el.w / 2 + 20 / z, el.y + el.h + m], top: [el.x + el.w / 2 - 20 / z, el.y - m] }[${JSON.stringify(side)}]; })()`);
        evalJs(`(() => { const el = ${byId(id)}; ${ptrB('pointermove', 'el.x + el.w / 2', 'el.y + el.h / 2')}; return true; })()`);
        evalJs(ptrB('pointermove', ix, iy));
        await frame();
        const shown = evalJs('whiteboardDebug.plus()');
        assert.deepEqual(shown, { side, drawn: true }, `only the ${side} plus at ${zoom} on ${id === st ? 'the sticky' : 'the rectangle'}`);
        for (const other of SIDES) {
          const [px, py] = evalJs(plusAtB(id, other));
          assert.equal(inkAt(px, py, 3), other === side, `the ${other} plus drawn: ${other === side} (pointer near ${side}, ${zoom})`);
        }
        // b. On the plus: the preview, with its arrow, instead of the plus.
        const [px, py] = evalJs(plusAtB(id, side));
        evalJs(ptrB('pointermove', px, py));
        await frame();
        assert.equal(evalJs('whiteboardDebug.plus().drawn'), false, `the plus gives way to its preview (${side}, ${zoom})`);
        const pv = evalJs('whiteboardDebug.preview()');
        assert.ok(pv && pv.route && pv.route.length >= 2, `the preview has its arrow (${side}, ${zoom})`);
        const mid = [(pv.route[0][0] + pv.route[pv.route.length - 1][0]) / 2, (pv.route[0][1] + pv.route[pv.route.length - 1][1]) / 2];
        assert.equal(inkAt(...mid, 1), true, `the preview arrow is drawn (${side}, ${zoom})`);
        assert.equal(pv.el.type, evalJs(`${byId(id)}.type`));
      }
      // A press in the band near a corner, on no plus, adds nothing.
      const n0 = count();
      const [cx, cy] = evalJs(`(() => { const el = ${byId(id)}; const z = whiteboardDebug.camera().zoom; return [el.x + el.w + 10 / z, el.y + el.h + 10 / z]; })()`);
      evalJs(ptrB('pointermove', cx, cy));
      evalJs(ptrB('pointerdown', cx, cy));
      evalJs(ptrB('pointerup', cx, cy));
      await frame();
      assert.equal(count(), n0, `a press beside the pluses adds nothing (${zoom})`);
      evalJs(key('Escape'));
    }
  }
  // A click on the rectangle's right plus adds a rectangle joined by an arrow.
  evalJs(`whiteboardDebug.zoomTo(1), (() => { const el = ${byId(rc)}; whiteboardDebug.lookAt(el.x + el.w, el.y + el.h / 2); })(), true`);
  await frame();
  const ids0 = evalJs('whiteboardDebug.elements().map(e => e.id)');
  {
    const [px, py] = evalJs(plusAtB(rc, 'right'));
    evalJs(`(() => { const el = ${byId(rc)}; ${ptrB('pointermove', 'el.x + el.w / 2', 'el.y + el.h / 2')}; return true; })()`);
    evalJs(ptrB('pointermove', px, py));
    evalJs(ptrB('pointerdown', px, py));
    evalJs(ptrB('pointerup', px, py));
  }
  await until(q('.board-editor'));
  await closeEditor();
  evalJs(key('Escape'));
  const added = evalJs(`whiteboardDebug.elements().filter(e => !${JSON.stringify(ids0)}.includes(e.id)).map(e => ({ id: e.id, type: e.type, from: e.from_id, to: e.to_id }))`);
  const rc2 = added.find((e) => e.type === 'rect').id;
  const link = added.find((e) => e.type === 'arrow');
  assert.ok(link && link.from === rc && link.to === rc2, 'Quick-add on a shape: a copy joined by an arrow');
  console.log('ok a-b: only the nearest plus shows and takes a click at 50%, 100% and 200%; its preview shows the arrow');

  // c. Alt-drag duplicates. The original stays; Mia sees nothing during the drag.
  await until('!whiteboardDebug.busy()');
  await untilIn(ab2, `${byId(rc2)}`, 5000);
  evalJs(pressOn(byId(rc)));
  await until(`whiteboardDebug.selection().join() === ${JSON.stringify(rc)}`);
  const orig = evalJs(`(() => { const e = ${byId(rc)}; return [e.x, e.y, e.w, e.h]; })()`);
  const nAna = count();
  const nMia = evalIn(ab2, 'whiteboardDebug.elements().length');
  const [ox, oy] = [orig[0] + orig[2] / 2, orig[1] + orig[3] / 2];
  const copyMove = (k) => ptrB('pointermove', ox + k * 26, oy + k * 20, { alt: true, buttons: 1 });
  evalJs(ptrB('pointerdown', ox, oy, { alt: true }));
  for (let k = 0; k <= 10; k++) evalJs(copyMove(k));
  await frame();
  assert.deepEqual(evalJs(`(() => { const e = ${byId(rc)}; return [e.x, e.y, e.w, e.h]; })()`), orig, 'the original stays in place during an Alt-drag');
  assert.equal(count(), nAna, 'nothing is created during the drag');
  assert.equal(inkAt(ox + 260, oy + 200, 4), true, 'a see-through copy follows the pointer');
  await sleep(2500);
  assert.equal(evalIn(ab2, 'whiteboardDebug.elements().length'), nMia, 'Mia sees nothing during the drag');
  evalJs(ptrB('pointerup', ox + 260, oy + 200, { alt: true }));
  await until(`whiteboardDebug.elements().length === ${nAna + 1} && !whiteboardDebug.busy()`);
  const copy = evalJs(`whiteboardDebug.elements().find(e => e.type === 'rect' && e.x === ${orig[0] + 260} && e.y === ${orig[1] + 200})`);
  assert.ok(copy, 'one copy, where the pointer let go');
  assert.deepEqual(evalJs(`(() => { const e = ${byId(rc)}; return [e.x, e.y, e.w, e.h]; })()`), orig, 'the original is where it was');
  assert.deepEqual(evalJs('whiteboardDebug.selection()'), [copy.id], 'the copy is the selection');
  await untilIn(ab2, `whiteboardDebug.elements().length === ${nMia + 1} && ${byId(copy.id)}`, 5000);
  // Undo removes the copy in one step, for Mia too.
  evalJs(key('z', { ctrlKey: true }));
  await until(`!${byId(copy.id)} && whiteboardDebug.elements().length === ${nAna} && !whiteboardDebug.busy()`);
  await untilIn(ab2, `!${byId(copy.id)}`, 5000);
  // Escape during an Alt-drag: nothing is created or sent.
  evalJs(pressOn(byId(rc)));
  evalJs(ptrB('pointerdown', ox, oy, { alt: true }));
  for (let k = 0; k <= 10; k++) evalJs(copyMove(k));
  evalJs(key('Escape', { altKey: true }));
  await frame();
  assert.equal(inkAt(ox + 260, oy + 200, 4), false, 'Escape takes the copy away');
  evalJs(ptrB('pointerup', ox + 260, oy + 200, { alt: true }));
  await sleep(2500);
  assert.equal(count(), nAna, 'Escape: nothing created');
  assert.equal(evalIn(ab2, 'whiteboardDebug.elements().length'), nMia, 'Escape: nothing reaches Mia');
  assert.deepEqual(evalJs(`(() => { const e = ${byId(rc)}; return [e.x, e.y, e.w, e.h]; })()`), orig, 'Escape: the original did not move');
  // Two rectangles and the arrow between them: the copy keeps its arrow.
  evalJs(key('Escape'));
  // A box round both selects them and the arrow (a press on the arrow would
  // land on the plus that sits over it).
  evalJs(`(() => { const a = ${byId(rc)}, b = ${byId(rc2)}; return ${drag('a.x - 60', 'a.y - 60', 'b.x + b.w + 60', 'b.y + b.h + 60')}; })()`);
  await until('whiteboardDebug.selection().length === 3');
  evalJs(ptrB('pointerdown', ox, oy, { alt: true }));
  for (let k = 0; k <= 10; k++) evalJs(copyMove(k));
  evalJs(ptrB('pointerup', ox + 260, oy + 200, { alt: true }));
  await until(`whiteboardDebug.elements().length === ${nAna + 3} && !whiteboardDebug.busy()`);
  const sel = evalJs('whiteboardDebug.selection()');
  const made = evalJs(`whiteboardDebug.elements().filter(e => ${JSON.stringify(sel)}.includes(e.id)).map(e => ({ id: e.id, type: e.type, from: e.from_id, to: e.to_id }))`);
  const madeArrow = made.find((e) => e.type === 'arrow');
  assert.equal(made.length, 3);
  assert.ok(madeArrow && sel.includes(madeArrow.from) && sel.includes(madeArrow.to), 'the copied arrow joins the two copies');
  evalJs(key('z', { ctrlKey: true }));
  await until(`whiteboardDebug.elements().length === ${nAna} && !whiteboardDebug.busy()`);
  console.log('ok c: Alt-drag keeps the original, one copy on release (Mia sees it then), Undo in one step, Escape cancels, arrows copied');

  // d. Alt + resize from the centre: a rectangle, then a section.
  evalJs(key('Escape'));
  evalJs(`whiteboardDebug.zoomTo(1), (() => { const el = ${byId(rc)}; whiteboardDebug.lookAt(el.x + el.w / 2, el.y + el.h / 2); })(), true`);
  await frame();
  const boxOf = (id) => evalJs(`(() => { const b = whiteboardDebug.drawnBox(${JSON.stringify(id)}); return [b.x, b.y, b.w, b.h]; })()`);
  const centreOf = (b) => [b[0] + b[2] / 2, b[1] + b[3] / 2];
  // Drag a handle: `steps` is a list of [dx, dy, alt, shift] from the handle.
  const resizeBy = async (id, handle, steps) => {
    const b = boxOf(id);
    const [hx, hy] = { se: [b[0] + b[2], b[1] + b[3]], e: [b[0] + b[2], b[1] + b[3] / 2], nw: [b[0], b[1]] }[handle];
    evalJs(ptrB('pointerdown', hx, hy, { alt: steps[0][2], shift: steps[0][3] }));
    for (const [dx, dy, alt, shift] of steps) {
      for (let k = 1; k <= 4; k++) evalJs(ptrB('pointermove', hx + dx * k / 4, hy + dy * k / 4, { alt, shift, buttons: 1 }));
    }
    const [dx, dy, alt, shift] = steps[steps.length - 1];
    evalJs(ptrB('pointerup', hx + dx, hy + dy, { alt, shift }));
    await until('!whiteboardDebug.busy()');
  };
  const nearly = (a, b, what) => assert.ok(Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1, `${what}: ${a} vs ${b}`);
  for (const shift of [false, true]) {
    evalJs(pressOn(byId(rc)));
    await until(`whiteboardDebug.selection().join() === ${JSON.stringify(rc)}`);
    const b0 = boxOf(rc);
    await resizeBy(rc, 'se', [[40, 20, true, shift]]);
    const b1 = boxOf(rc);
    nearly(centreOf(b1), centreOf(b0), `Alt${shift ? ' + Shift' : ''} keeps the rectangle's centre`);
    assert.ok(b1[2] > b0[2] + 70, `the rectangle grew on both sides (${b0} -> ${b1})`);
    if (shift) assert.ok(Math.abs(b1[2] / b1[3] - b0[2] / b0[3]) < 0.05, 'Shift keeps the proportions');
    await untilIn(ab2, `(() => { const e = ${byId(rc)}; return e && e.w === ${b1[2]}; })()`, 5000);
  }
  // Letting go of Alt during the drag: the opposite (left) edge stays put.
  {
    const b0 = boxOf(rc);
    await resizeBy(rc, 'e', [[30, 0, true, false], [30, 0, false, false]]);
    const b1 = boxOf(rc);
    assert.equal(b1[0], b0[0], 'without Alt again, the left edge stays put');
    assert.equal(b1[2], b0[2] + 30);
  }
  // A section, by its east handle and its corner.
  evalJs(key('Escape'));
  evalJs(`${q('button[aria-label="Section"]')}.click(), true`);
  evalJs(drag(B[0] - 200, B[1] + 900, B[0] + 500, B[1] + 1300));
  const sec = `whiteboardDebug.elements().find(e => e.type === 'section' && e.x < ${B[0] + 1000} && e.y < ${B[1] + 2000})`;
  await until(`${sec} && whiteboardDebug.naming() === (${sec}).id`);
  evalJs(`(() => { const i = ${q('.board-section-name input')}; i.value = 'Centre'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true; })()`);
  await until(`${sec}.name === 'Centre' && !whiteboardDebug.naming() && !whiteboardDebug.busy()`);
  const sid = evalJs(`${sec}.id`);
  for (const [handle, shift] of [['e', false], ['nw', true]]) {
    evalJs(`whiteboardDebug.zoomTo(1), (() => { const el = ${byId(sid)}; whiteboardDebug.lookAt(el.x + el.w / 2, el.y + el.h / 2); })(), true`);
    await frame();
    if (evalJs('whiteboardDebug.selection().join()') !== sid) {
      // A section is selected by its name.
      evalJs(`(() => { const b = whiteboardDebug.nameBox(${JSON.stringify(sid)}); return ${ptrB('pointerdown', 'b.x + 10', 'b.y + b.h / 2')} && ${ptrB('pointerup', 'b.x + 10', 'b.y + b.h / 2')}; })()`);
      await until(`whiteboardDebug.selection().join() === ${JSON.stringify(sid)}`);
    }
    const b0 = boxOf(sid);
    await resizeBy(sid, handle, [[handle === 'e' ? 50 : -40, handle === 'e' ? 0 : -30, true, shift]]);
    const b1 = boxOf(sid);
    nearly(centreOf(b1), centreOf(b0), `Alt${shift ? ' + Shift' : ''} keeps the section's centre (${handle})`);
    assert.ok(b1[2] > b0[2] + 70, `the section grew on both sides (${b0} -> ${b1})`);
  }
  evalJs(key('Escape'));
  console.log('ok d: Alt + resize keeps the centre of a rectangle and a section, with and without Shift');
  console.log('canvas: all passed');
} finally {
  try { ab('close'); } catch { /* already closed */ }
  if (used2) { try { ab2('close'); } catch { /* already closed */ } }
  server?.kill();
  rmSync(data, { recursive: true, force: true });
}
