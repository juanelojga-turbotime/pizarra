// The step helpers inside People (gui/ui/steps.js, issue #184): confirmStep
// (Cancel, back arrow, Escape, the scrim rule) and nameForm (empty name,
// name_taken, other errors, the scrim rule with two name fields open).
// A small fake DOM: just what h(), textField() and steps.js touch.
import { test } from 'node:test';
import assert from 'node:assert/strict';

class FakeElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.attrs = {};
    this.listeners = {};
    this.dataset = {};
    this.hidden = false;
    this.value = '';
    this._text = '';
    this.focused = 0;
    this.style = { setProperty() {} };
    const el = this;
    this.classList = {
      add: (c) => { if (!el.classes().includes(c)) el.className = [...el.classes(), c].join(' '); },
      remove: (c) => { el.className = el.classes().filter((x) => x !== c).join(' '); },
      contains: (c) => el.classes().includes(c),
    };
    this.className = '';
  }

  classes() { return this.className.split(/\s+/).filter(Boolean); }
  get id() { return this.attrs.id || ''; }
  set id(v) { this.attrs.id = v; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = []; this._text = String(v); }
  setAttribute(k, v) { if (k === 'class') this.className = String(v); else this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  append(...kids) {
    for (const k of kids) {
      const node = typeof k === 'string' ? Object.assign(new FakeElement('#text'), { _text: k }) : k;
      node.parentElement?.children.splice(node.parentElement.children.indexOf(node), 1);
      node.parentElement = this;
      this.children.push(node);
    }
  }
  appendChild(k) { this.append(k); return k; }
  replaceChildren(...kids) {
    for (const c of this.children) c.parentElement = null;
    this.children = [];
    this.append(...kids);
  }
  remove() {
    if (!this.parentElement) return;
    this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1);
    this.parentElement = null;
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  focus() { this.focused += 1; }
  select() {}
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  // Only ".class" selectors: all steps.js asks for.
  querySelectorAll(sel) { return this.all().filter((e) => e.classList.contains(sel.slice(1))); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

globalThis.document ??= { createElement: (tag) => new FakeElement(tag) };

const { confirmStep, nameForm } = await import('../../gui/ui/steps.js');

function fire(el, type, props = {}) {
  const event = { type, target: el, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
    stopPropagation() {}, ...props };
  for (const fn of el.listeners[type] || []) fn(event);
  return event;
}

const t = (k) => k;
const byText = (root, text) => root.all().find((e) => e.tagName === 'BUTTON' && e.textContent === text);

function fakePanel() {
  const el = new FakeElement('dialog');
  const panel = { el, title: '', back: null, escape: null,
    setTitle(v) { panel.title = v; },
    setBack(fn) { panel.back = fn; },
    setEscape(fn) { panel.escape = fn; } };
  return panel;
}

function stepFor(panel) {
  const body = new FakeElement('div');
  const footer = new FakeElement('div');
  panel.el.append(body, footer);
  const answer = confirmStep({ t, panel, body, footer, title: 'Remove Ana?', text: 'Ana loses every board.',
    confirmLabel: 'Remove' });
  return { body, footer, answer };
}

test('confirmStep: the question takes the view, Cancel first; Remove answers yes', async () => {
  const panel = fakePanel();
  const { body, footer, answer } = stepFor(panel);
  assert.equal(panel.title, 'Remove Ana?');
  assert.equal(body.textContent, 'Ana loses every board.');
  assert.deepEqual(footer.children.map((b) => b.textContent), ['common.cancel', 'Remove'], 'Cancel on top in a column');
  assert.equal(panel.el.dataset.purpose, 'form', 'a scrim click does not answer');
  assert.ok(panel.el.getAttribute('aria-describedby'));
  fire(byText(footer, 'Remove'), 'click');
  assert.equal(await answer, true);
  assert.equal(panel.el.dataset.purpose, undefined, 'the scrim rule is back as it was');
  assert.equal(panel.escape, null);
  assert.equal(panel.back, null);
  assert.equal(panel.el.getAttribute('aria-describedby'), null);
});

test('confirmStep: Cancel, the back arrow and Escape all answer no, once', async () => {
  for (const how of ['cancel', 'back', 'escape']) {
    const panel = fakePanel();
    const { footer, answer } = stepFor(panel);
    if (how === 'cancel') fire(byText(footer, 'common.cancel'), 'click');
    if (how === 'back') panel.back();
    if (how === 'escape') panel.escape();
    fire(byText(footer, 'Remove'), 'click'); // too late: already answered
    assert.equal(await answer, false, how);
  }
});

test('confirmStep keeps a form panel a form', async () => {
  const panel = fakePanel();
  panel.el.dataset.purpose = 'form';
  const { footer, answer } = stepFor(panel);
  fire(byText(footer, 'common.cancel'), 'click');
  await answer;
  assert.equal(panel.el.dataset.purpose, 'form');
});

function nameFor(panel, opts = {}) {
  const done = [];
  const form = nameForm({ t, panel, label: 'Name', value: opts.value ?? 'Ana', submitLabel: 'Save',
    save: opts.save || (async () => {}), failed: opts.failed, onDone: (saved) => done.push(saved) });
  panel.el.append(form);
  const input = form.all().find((e) => e.tagName === 'INPUT');
  const status = form.all().find((e) => e.classList.contains('pana-field__status--error'));
  return { form, input, status, done };
}

const submit = async (form) => {
  const e = fire(form, 'submit');
  await new Promise((r) => setTimeout(r, 0));
  return e;
};

test('nameForm: an empty name says so under the field and saves nothing', async () => {
  let saves = 0;
  const panel = fakePanel();
  const { form, input, status, done } = nameFor(panel, { save: async () => { saves += 1; } });
  input.value = '   ';
  await submit(form);
  assert.equal(saves, 0);
  assert.equal(status.hidden, false);
  assert.equal(status.textContent, 'common.nameEmpty');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.deepEqual(done, []);
  fire(input, 'input');
  assert.equal(status.hidden, true, 'typing clears the error');
});

test('nameForm: Save sends the trimmed name and ends with saved true', async () => {
  const sent = [];
  const panel = fakePanel();
  const { form, input, done } = nameFor(panel, { save: async (n) => { sent.push(n); } });
  input.value = '  Ana Ruiz ';
  await submit(form);
  assert.deepEqual(sent, ['Ana Ruiz']);
  assert.deepEqual(done, [true]);
  assert.equal(panel.el.dataset.purpose, undefined);
});

test('nameForm: name_taken shows under the field; other errors go to failed', async () => {
  const failed = [];
  const panel = fakePanel();
  let code = 'name_taken';
  const { form, status, done } = nameFor(panel, { failed: (e) => failed.push(e.code),
    save: async () => { throw Object.assign(new Error('x'), { code }); } });
  await submit(form);
  assert.equal(status.hidden, false);
  assert.deepEqual(failed, []);
  code = 'internal';
  await submit(form);
  assert.deepEqual(failed, ['internal']);
  assert.deepEqual(done, [], 'the field stays open after an error');
});

test('nameForm: Cancel and Escape end with saved false', () => {
  for (const how of ['cancel', 'escape']) {
    const panel = fakePanel();
    const { form, input, done } = nameFor(panel);
    if (how === 'cancel') fire(byText(form, 'common.cancel'), 'click');
    else fire(input, 'keydown', { key: 'Escape' });
    assert.deepEqual(done, [false], how);
    assert.equal(panel.el.dataset.purpose, undefined, how);
  }
});

test('nameForm: with two name fields open, the scrim rule holds until the last one ends', () => {
  const panel = fakePanel();
  const a = nameFor(panel);
  const b = nameFor(panel);
  fire(byText(a.form, 'common.cancel'), 'click');
  a.form.remove();
  assert.equal(panel.el.dataset.purpose, 'form', 'the other field is still open');
  fire(byText(b.form, 'common.cancel'), 'click');
  assert.equal(panel.el.dataset.purpose, undefined);
});

test('nameForm: a field replaced without ending does not keep the scrim rule', () => {
  const panel = fakePanel();
  const a = nameFor(panel); // Rename on row A ...
  const b = nameFor(panel); // ... then Rename on row B: A is drawn away
  a.form.remove();
  fire(byText(b.form, 'common.cancel'), 'click');
  assert.equal(panel.el.dataset.purpose, undefined);
});

test('nameForm keeps a form panel a form', () => {
  const panel = fakePanel();
  panel.el.dataset.purpose = 'form';
  const { form } = nameFor(panel);
  fire(byText(form, 'common.cancel'), 'click');
  assert.equal(panel.el.dataset.purpose, 'form');
});
