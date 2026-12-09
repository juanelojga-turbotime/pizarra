// The probe screen (whiteboard-plan.md, step 1). It checks what the platform gives
// the trick and builds one report to copy. Board text never comes through here;
// every value is set with textContent.
const PAYLOAD_KIB = [32, 64, 96, 100, 120, 127, 129, 256, 1024];
// Failures that say nothing about size. Not bad_request: Pana may answer a field
// that is too big with HTTP 400, and that is the edge this test looks for.
const NOT_SIZE_ERRORS = new Set(['offline', 'share_ended', 'no_caller']);
const SHOWN_MESSAGES = new Set(['pana:theme', 'mano-trick-data-changed']);
const KEYS = [
  ['space', 'Space', (e) => e.code === 'Space' && !mod(e)],
  ['delete', 'Delete', (e) => e.key === 'Delete'],
  ['backspace', 'Backspace', (e) => e.key === 'Backspace'],
  ['letter', null, (e) => /^Key[A-Z]$/.test(e.code) && !mod(e)],
  ['shift1', 'Shift+1', (e) => e.code === 'Digit1' && e.shiftKey && !mod(e)],
  ['modz', 'Ctrl/Cmd+Z', (e) => mod(e) && e.code === 'KeyZ' && !e.shiftKey],
  ['modshiftz', 'Ctrl/Cmd+Shift+Z', (e) => mod(e) && e.code === 'KeyZ' && e.shiftKey],
  ['modc', 'Ctrl/Cmd+C', (e) => mod(e) && e.code === 'KeyC'],
  ['modv', 'Ctrl/Cmd+V', (e) => mod(e) && e.code === 'KeyV'],
  ['modd', 'Ctrl/Cmd+D', (e) => mod(e) && e.code === 'KeyD'],
  ['moda', 'Ctrl/Cmd+A', (e) => mod(e) && e.code === 'KeyA'],
  ['modb', 'Ctrl/Cmd+B', (e) => mod(e) && e.code === 'KeyB'],
  ['modshiftl', 'Ctrl/Cmd+Shift+L', (e) => mod(e) && e.shiftKey && e.code === 'KeyL'],
];
const LEAVE_ARMED = 'whiteboard.probe.leaveArmed';   // sessionStorage: survives the reload
const LEAVE_RESULT = 'whiteboard.probe.leaveResult'; // localStorage

function mod(e) { return e.ctrlKey || e.metaKey; }

function storage(kind) {
  try { return window[kind]; } catch { return null; }
}
function readStore(kind, key) {
  try { return storage(kind)?.getItem(key) ?? null; } catch { return null; }
}
function writeStore(kind, key, value) {
  try {
    if (value === null) storage(kind)?.removeItem(key);
    else storage(kind)?.setItem(key, value);
  } catch { /* storage blocked: the probe still works */ }
}

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'className') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

let groupCount = 0;
function group(title, rows, helper) {
  const id = `g-${++groupCount}`;
  return h('section', { className: 'pana-group', 'aria-labelledby': id },
    h('h2', { className: 'pana-group__label', id }, title),
    h('div', { className: 'pana-group__card' }, rows),
    helper ? h('p', { className: 'pana-group__helper' }, helper) : null);
}

// A value row; returns [row, value span].
function valueRow(label) {
  const value = h('span', { className: 'pana-group__value probe-value' }, '…');
  return [h('div', { className: 'pana-group__row' }, h('span', { className: 'probe-row-text' }, label), value), value];
}

function dot(ok) {
  const cls = ok === null ? '' : ok ? ' pana-status-dot--success' : ' pana-status-dot--error';
  return h('span', { className: `pana-status-dot${cls}`, 'aria-hidden': 'true' });
}

function kib(n) { return `${n} KiB`; }

// True when the doubling pass found no edge to narrow down: nothing got through,
// or a failure said nothing about size (host unreachable, share ended).
export function payloadStops(steps) {
  const failed = steps.filter((s) => !s.ok);
  if (!failed.length) return false;
  return !steps.some((s) => s.ok) || failed.some((s) => NOT_SIZE_ERRORS.has(s.error));
}

export function startProbe({ view, api, t, lang, params, sdkUrl, sdkError }) {
  const report = {
    probe: 'com.turbo.pizarra step 1',
    at: new Date().toISOString(),
    user_agent: navigator.userAgent,
    path: location.pathname,
    sdk: { url_rewritten: !sdkUrl.includes('{{'), loaded: !sdkError, error: sdkError },
    caller: null,
    overview: null,
    payload: { steps: [], largest_ok_chars: null, smallest_failed_chars: null },
    messages: { data_changed: 0, last_trick_id: null, log: [] },
    language: { navigator: [...(navigator.languages || [])], chosen: lang },
    theme: { initial: document.documentElement.dataset.theme, changes: [] },
    params: { names: [...new URLSearchParams(location.search).keys()], board: params.board },
    paste: [],
    keys: {},
    keys_log: [],
    leave_warning: readStore('localStorage', LEAVE_RESULT),
  };
  const set = (span, text) => { span.textContent = text == null || text === '' ? t('common.notSet') : String(text); };
  const errorText = (err) => `${err.code}${err.http && err.http !== 200 ? ` (HTTP ${err.http})` : ''}`;

  // ---- header ----
  const badge = h('span', { className: 'pana-badge pana-badge--blue' }, t('probe.badge', { version: '…' }));
  const intro = h('p', { className: 'probe-intro' }, t('probe.intro'));

  // ---- caller ----
  const [rRole, vRole] = valueRow(t('caller.role'));
  const [rId, vId] = valueRow(t('caller.id'));
  const [rEmail, vEmail] = valueRow(t('caller.email'));
  const [rPerm, vPerm] = valueRow(t('caller.permission'));
  const [rTrick, vTrick] = valueRow(t('caller.trick'));
  const [rPath, vPath] = valueRow(t('caller.path'));
  const [rOverview, vOverview] = valueRow(t('caller.overview'));
  const refresh = h('button', { className: 'pana-button pana-button--secondary pana-button--sm', type: 'button', onClick: () => loadCaller() }, t('common.refresh'));
  set(vPath, location.pathname);

  // ---- environment ----
  const [rSdk, vSdk] = valueRow(t('env.sdk'));
  const [rVersion, vVersion] = valueRow(t('env.version'));
  const [rSize, vSize] = valueRow(t('env.size'));
  const [rLargest, vLargest] = valueRow(t('env.largest'));
  const [rVars, vVars] = valueRow(t('env.trickVars'));
  const [rRuntime, vRuntime] = valueRow(t('env.runtime'));
  const [rSchema, vSchema] = valueRow(t('env.schema'));
  const [rInstall, vInstall] = valueRow(t('env.install'));
  const [rRuns, vRuns] = valueRow(t('env.installRuns'));
  const [rData, vData] = valueRow(t('env.dataFolder'));
  set(vSdk, sdkError ? t('env.sdkFailed', { error: sdkError }) : t('env.sdkOk'));

  async function loadCaller() {
    refresh.setAttribute('aria-busy', 'true');
    try {
      const p = await api.probe();
      report.caller = p;
      set(vRole, p.role); set(vId, p.caller_id); set(vEmail, p.caller_email);
      set(vPerm, p.caller_permission); set(vTrick, p.trick_id);
      set(vVersion, p.version);
      badge.textContent = t('probe.badge', { version: p.version });
      set(vSize, t('env.sizeValue', { bytes: p.env_bytes, count: p.env_vars }));
      set(vLargest, t('env.bytes', { bytes: p.largest_var_bytes }) + (p.largest_var_is_trick ? ' (TRICK_)' : ''));
      set(vVars, (p.trick_vars || []).join(', '));
      set(vRuntime, `${p.python} / ${p.sqlite}`);
      set(vSchema, p.db_error ? t('env.dbError', { error: p.db_error }) : p.schema_version);
      const inst = p.install;
      set(vInstall, inst ? (inst.got_trick_app_support ? t('common.yes') : t('common.no')) : t('common.unknown'));
      set(vRuns, inst ? inst.runs : t('common.unknown'));
      set(vData, p.app_support);
    } catch (err) {
      report.caller = { error: err.code, http: err.http, detail: err.detail };
      set(vRole, errorText(err));
    }
    try {
      const o = await api.overview();
      report.overview = o;
      set(vOverview, t('caller.overviewOk', { boards: o.boards, elements: o.elements }));
    } catch (err) {
      report.overview = { error: err.code, http: err.http };
      set(vOverview, `${errorText(err)}: ${t(`error.${err.code}`)}`);
    }
    refresh.removeAttribute('aria-busy');
  }

  // ---- payload ----
  const payloadLog = h('pre', { className: 'probe-log' }, t('payload.none'));
  const [rBest, vBest] = valueRow(t('payload.largest'));
  set(vBest, t('payload.none'));
  const runPayload = h('button', { className: 'pana-button pana-button--primary pana-button--sm', type: 'button', onClick: () => payloadTest() }, t('payload.run'));
  let payloadRunning = false;

  async function echo(chars) {
    const started = performance.now();
    try {
      const r = await api.probeEcho('a'.repeat(chars));
      const step = { chars, ok: r.length === chars, encoded_bytes: r.encoded_bytes, ms: Math.round(performance.now() - started) };
      report.payload.steps.push(step);
      return step;
    } catch (err) {
      const step = { chars, ok: false, error: err.code, http: err.http, detail: err.detail.slice(0, 160), ms: Math.round(performance.now() - started) };
      report.payload.steps.push(step);
      return step;
    }
  }
  function showSteps() {
    payloadLog.textContent = report.payload.steps.map((s) => (s.ok
      ? t('payload.stepOk', { chars: s.chars, bytes: s.encoded_bytes, ms: s.ms })
      : t('payload.stepFailed', { chars: s.chars, code: s.error, http: s.http ?? '-', detail: s.detail || '', ms: s.ms }))).join('\n');
  }
  async function payloadTest() {
    if (payloadRunning) return;
    payloadRunning = true;
    runPayload.setAttribute('aria-busy', 'true');
    runPayload.setAttribute('aria-disabled', 'true');
    report.payload.steps = [];
    let ok = 0;
    let bad = null;
    for (const k of PAYLOAD_KIB) {
      const step = await echo(k * 1024);
      showSteps();
      if (step.ok) ok = Math.max(ok, step.chars);
      else if (bad === null || step.chars < bad) bad = step.chars;
    }
    // No edge to find (see payloadStops): report, don't search.
    if (payloadStops(report.payload.steps)) {
      report.payload.largest_ok_chars = ok || null;
      report.payload.smallest_failed_chars = bad;
      report.payload.stopped = true;
      set(vBest, t('payload.stopped'));
      runPayload.removeAttribute('aria-busy');
      runPayload.removeAttribute('aria-disabled');
      payloadRunning = false;
      return;
    }
    // Narrow the edge down to 16 characters.
    if (bad !== null && ok < bad) {
      let lo = ok;
      let hi = bad;
      while (hi - lo > 16) {
        const mid = Math.floor((lo + hi) / 2);
        const step = await echo(mid);
        showSteps();
        if (step.ok) lo = mid; else hi = mid;
      }
      ok = lo; bad = hi;
    }
    report.payload.largest_ok_chars = ok;
    report.payload.smallest_failed_chars = bad;
    set(vBest, bad === null ? `≥ ${kib(PAYLOAD_KIB.at(-1))}` : t('payload.edge', { ok, kib: (ok / 1024).toFixed(1), bad }));
    runPayload.removeAttribute('aria-busy');
    runPayload.removeAttribute('aria-disabled');
    payloadRunning = false;
  }

  // ---- messages ----
  const [rChanged, vChanged] = valueRow(t('messages.dataChanged'));
  const [rLastTrick, vLastTrick] = valueRow(t('messages.lastTrick'));
  const messageLog = h('pre', { className: 'probe-log' }, t('messages.empty'));
  set(vChanged, 0);
  set(vLastTrick, null);
  window.addEventListener('message', (event) => {
    const data = event.data;
    const type = data && typeof data === 'object' ? String(data.type ?? '(no type)') : `(${typeof data})`;
    const from = event.source === window ? 'self' : event.source === parent ? 'parent' : 'other';
    const entry = { at: Math.round(performance.now()), type, from, keys: data && typeof data === 'object' ? Object.keys(data) : [] };
    if (SHOWN_MESSAGES.has(type)) entry.data = data;
    report.messages.log.push(entry);
    if (report.messages.log.length > 60) report.messages.log.shift();
    if (type === 'mano-trick-data-changed') {
      report.messages.data_changed += 1;
      report.messages.last_trick_id = data.trick_id ?? null;
      set(vChanged, report.messages.data_changed);
      set(vLastTrick, data.trick_id);
    }
    messageLog.textContent = report.messages.log.slice(-12).map((m) => `${m.type}  ${t('messages.from', { from: m.from })}  [${m.keys.join(', ')}]${m.data ? `  ${JSON.stringify(m.data).slice(0, 120)}` : ''}`).join('\n');
  });

  // ---- language and theme ----
  const [rNav, vNav] = valueRow(t('lang.navigator'));
  const [rChosen, vChosen] = valueRow(t('lang.chosen'));
  const [rTheme, vTheme] = valueRow(t('lang.theme'));
  const [rThemeChanges, vThemeChanges] = valueRow(t('lang.themeChanges'));
  const [rParams, vParams] = valueRow(t('lang.params'));
  const [rBoard, vBoard] = valueRow(t('lang.board'));
  set(vNav, report.language.navigator.join(', '));
  set(vChosen, lang);
  set(vTheme, report.theme.initial);
  set(vThemeChanges, 0);
  set(vParams, report.params.names.join(', ') || t('common.none'));
  set(vBoard, params.board);
  new MutationObserver(() => {
    const now = document.documentElement.dataset.theme;
    report.theme.changes.push({ at: Math.round(performance.now()), theme: now });
    set(vTheme, now);
    set(vThemeChanges, report.theme.changes.length);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // ---- paste ----
  const [rPaste, vPaste] = valueRow(t('paste.result'));
  set(vPaste, 0);
  function onPaste(where) {
    return (event) => {
      const types = [...(event.clipboardData?.types || [])];
      const text = event.clipboardData?.getData('text/plain') ?? '';
      report.paste.push({ where, types, text_length: text.length });
      set(vPaste, report.paste.map((p) => `${p.where}: ${p.text_length} chars [${p.types.join(', ')}]`).join('; '));
      event.preventDefault();
    };
  }
  const pasteArea = h('textarea', { className: 'pana-text-area__control', id: 'probe-paste', rows: '2', onPaste: onPaste('text box') });
  const pasteField = h('div', { className: 'pana-field probe-field' },
    h('label', { className: 'pana-field__label', for: 'probe-paste' }, t('paste.label')),
    h('div', { className: 'pana-text-area' }, pasteArea));

  // ---- keys ----
  const keyRows = {};
  const keyChecks = KEYS.map(([id, label]) => {
    const [row, value] = valueRow(label ?? t('keys.letter'));
    value.replaceChildren(dot(null));
    keyRows[id] = value;
    report.keys[id] = false;
    return row;
  });
  const keysLog = h('pre', { className: 'probe-log' }, '');
  const keyArea = h('div', { className: 'probe-keys', tabindex: '0', role: 'textbox', 'aria-label': t('keys.area'), onPaste: onPaste('key area') }, t('keys.area'));
  keyArea.addEventListener('keydown', (event) => {
    const entry = { key: event.key, code: event.code, ctrl: event.ctrlKey, meta: event.metaKey, shift: event.shiftKey, alt: event.altKey, prevented_before: event.defaultPrevented };
    report.keys_log.push(entry);
    if (report.keys_log.length > 80) report.keys_log.shift();
    for (const [id, , test] of KEYS) {
      if (test(event) && !report.keys[id]) {
        report.keys[id] = true;
        keyRows[id].replaceChildren(dot(true), ` ${t('common.yes')}`);
      }
    }
    keysLog.textContent = report.keys_log.slice(-6).map((k) => `${[k.ctrl && 'Ctrl', k.meta && 'Cmd', k.alt && 'Alt', k.shift && 'Shift'].filter(Boolean).join('+')}${k.ctrl || k.meta || k.alt || k.shift ? '+' : ''}${k.key}  (${k.code})${k.prevented_before ? `  ${t('keys.prevented')}` : ''}`).join('\n');
    // Stop the browser's own action only here, never for Cmd/Ctrl+K (Pana's palette).
    if (!(mod(event) && event.code === 'KeyK') && event.key !== 'Tab') event.preventDefault();
  });

  // ---- leave warning ----
  const wasArmed = readStore('sessionStorage', LEAVE_ARMED) === '1';
  const [rLeave, vLeave] = valueRow(t('leave.result'));
  set(vLeave, report.leave_warning ?? t('common.unknown'));
  const onBeforeUnload = (event) => { event.preventDefault(); event.returnValue = ''; };
  const leaveSwitch = h('input', { type: 'checkbox', role: 'switch', className: 'pana-switch', checked: wasArmed });
  function arm(on) {
    if (on) window.addEventListener('beforeunload', onBeforeUnload);
    else window.removeEventListener('beforeunload', onBeforeUnload);
    writeStore('sessionStorage', LEAVE_ARMED, on ? '1' : null);
  }
  leaveSwitch.addEventListener('change', () => arm(leaveSwitch.checked));
  if (wasArmed) arm(true);
  const leaveRow = h('label', { className: 'pana-group__row' },
    h('span', { className: 'pana-switch-field__labels' },
      h('span', { className: 'pana-switch-field__label' }, t('leave.arm')),
      h('span', { className: 'pana-switch-field__description' }, t('leave.armDescription'))),
    leaveSwitch);
  function answerLeave(answer) {
    report.leave_warning = answer;
    writeStore('localStorage', LEAVE_RESULT, answer);
    set(vLeave, answer);
    leaveQuestion.remove();
    leaveSwitch.checked = false;
    arm(false);
  }
  const leaveQuestion = wasArmed
    ? h('div', { className: 'pana-banner-frame', role: 'status' },
      h('div', { className: 'pana-banner pana-banner--info' },
        h('div', { className: 'pana-banner__content' },
          h('div', { className: 'pana-banner__description' }, t('leave.question')),
          h('div', { className: 'probe-actions' },
            h('button', { className: 'pana-button pana-button--secondary pana-button--sm', type: 'button', onClick: () => answerLeave('warned') }, t('leave.yes')),
            h('button', { className: 'pana-button pana-button--secondary pana-button--sm', type: 'button', onClick: () => answerLeave('did_not_warn') }, t('leave.no'))))))
    : null;

  // ---- report ----
  const reportText = h('textarea', { className: 'pana-text-area__control', rows: '4', readonly: true, 'aria-label': t('report.title') });
  const reportField = h('div', { className: 'probe-field', hidden: true }, h('div', { className: 'pana-text-area' }, reportText));
  const copy = h('button', { className: 'pana-button pana-button--primary', type: 'button', onClick: copyReport }, t('report.copy'));
  async function copyReport() {
    const text = JSON.stringify(report, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      window.PanaToast?.show({ message: t('report.copied') });
    } catch {
      reportField.hidden = false;
      reportText.value = text;
      reportText.select();
      window.PanaToast?.show({ message: t('report.copyFailed') });
    }
  }

  view.replaceChildren(...[
    h('div', {}, badge),
    intro,
    leaveQuestion,
    group(t('caller.title'), [rRole, rId, rEmail, rPerm, rTrick, rPath, rOverview, h('div', { className: 'probe-actions' }, refresh)], t('caller.helper')),
    group(t('env.title'), [rSdk, rVersion, rSize, rLargest, rVars, rRuntime, rSchema, rInstall, rRuns, rData]),
    group(t('payload.title'), [rBest, h('div', { className: 'probe-actions' }, runPayload), payloadLog], t('payload.helper')),
    group(t('messages.title'), [rChanged, rLastTrick, messageLog], t('messages.helper')),
    group(t('lang.title'), [rNav, rChosen, rTheme, rThemeChanges, rParams, rBoard], t('lang.helper')),
    group(t('paste.title'), [pasteField, rPaste], t('paste.helper')),
    group(t('keys.title'), [keyArea, ...keyChecks, keysLog], t('keys.helper')),
    group(t('leave.title'), [leaveRow, rLeave]),
    group(t('report.title'), [h('div', { className: 'probe-actions' }, copy), reportField], t('report.helper')),
  ].filter(Boolean));
  loadCaller();
}
