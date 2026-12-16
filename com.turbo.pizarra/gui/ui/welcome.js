// First-open welcome: a short three-step Dialog that says what Whiteboard is
// for and how sharing works. Shown once per person; the seen flag lives in the
// trick's app_support (get_onboarding / seen_onboarding), never in the browser.
import { h, newId } from './dom.js';

const STEPS = ['welcome.s1', 'welcome.s2', 'welcome.s3'];

export async function maybeWelcome(api, t) {
  let seen = true;
  try { seen = !!(await api.getOnboarding()).seen; } catch { return; }
  if (seen) return;
  await showWelcome(t);
  try { await api.seenOnboarding(); } catch { /* shown again next time */ }
}

function showWelcome(t) {
  let i = 0;
  const titleId = newId('welcome-title');
  const title = h('h2', { className: 'pana-dialog__title', id: titleId });
  const body = h('p', {});
  const step = h('p', { className: 'pana-dialog__description' });
  const back = h('button', { type: 'button', className: 'pana-button pana-button--secondary' }, t('welcome.back'));
  const next = h('button', { type: 'button', className: 'pana-button pana-button--primary' });
  const dialog = h('dialog', { className: 'pana-dialog', 'aria-labelledby': titleId, style: { '--pana-dialog-width': '440px' } },
    h('div', { className: 'pana-dialog__form' },
      h('div', { className: 'pana-dialog__header' }, h('div', { className: 'pana-dialog__titles' }, title, step)),
      h('div', { className: 'pana-dialog__content' }, body),
      h('div', { className: 'pana-dialog__footer' }, back, next)));
  const render = () => {
    title.textContent = t(`${STEPS[i]}.title`);
    body.textContent = t(`${STEPS[i]}.text`);
    step.textContent = `${i + 1} / ${STEPS.length}`;
    back.hidden = i === 0;
    next.textContent = t(i === STEPS.length - 1 ? 'welcome.start' : 'welcome.next');
  };
  document.body.append(dialog);
  return new Promise((resolve) => {
    back.addEventListener('click', () => { if (i > 0) { i -= 1; render(); } });
    next.addEventListener('click', () => { if (i < STEPS.length - 1) { i += 1; render(); } else dialog.close(); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(); });
    render();
    dialog.showModal();
    setTimeout(() => next.focus(), 50);
  });
}
