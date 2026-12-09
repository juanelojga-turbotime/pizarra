// The export dialog (whiteboard-frontend.md, section 17; product 6.8): what to
// export (the whole board, the selection, or one section, picked with a
// Selector), and "2x size". A Dialog, or a BottomSheet on a narrow board. The
// picture is drawn by png.js; this file only asks.
import { h, newId } from './dom.js';
import { icon } from '../icons.js';
import { openPanel } from './panel.js';

// The choices and which are open. No DOM: tests import it.
export function exportChoices(t, { selected, sections }) {
  return [
    { value: 'board', label: t('export.board'), disabled: false },
    { value: 'selection', label: t('export.selection'), disabled: !selected,
      hint: selected ? t('export.selected', { n: selected }) : t('export.noSelection') },
    { value: 'section', label: t('export.section'), disabled: !sections.length,
      hint: sections.length ? null : t('export.noSections') },
  ];
}

// openExport({t, selected: count, sections: [{id, name}], onExport({what, sectionId, scale})})
export function openExport({ t, selected, sections, onExport }) {
  const groupId = newId('export');
  const labelId = newId('export-label');
  const choices = exportChoices(t, { selected, sections });
  let what = selected ? 'selection' : 'board';
  let sectionId = sections[0]?.id || null;

  const radios = choices.map((c) => {
    const input = h('input', { type: 'radio', className: 'pana-radio', name: groupId, value: c.value,
      disabled: c.disabled, checked: c.value === what });
    input.checked = c.value === what;
    input.addEventListener('change', () => { if (input.checked) { what = c.value; sync(); } });
    return h('label', { className: 'pana-radio-list__item' }, input,
      h('span', { className: 'pana-radio-list__content' },
        h('span', { className: 'pana-radio-list__label' }, c.label),
        c.hint ? h('span', { className: 'pana-radio-list__description' }, c.hint) : null));
  });

  // The section picker: the design system's Selector, or a plain select when it is missing.
  let picker = null;
  let pickerEl = null;
  const holder = h('div', { className: 'export-section' });
  if (sections.length) {
    const pid = newId('export-section');
    const nameOf = (s) => s.name || t('section.untitled');
    if (window.PanaSelector?.attach) {
      const button = h('button', { id: pid, className: 'pana-selector__value', type: 'button', role: 'combobox' },
        h('span', {}, nameOf(sections[0])));
      pickerEl = h('div', { className: 'pana-field' },
        h('div', { className: 'pana-field__labels' }, h('label', { className: 'pana-field__label', for: pid }, t('export.whichSection'))),
        h('div', { className: 'pana-selector' }, button, icon('arrow-down-01', 'pana-icon pana-icon--sm pana-icon--secondary')));
      picker = { button, items: sections.map((s) => ({ value: s.id, label: nameOf(s) })) };
    } else {
      const select = h('select', { id: pid }, sections.map((s) => h('option', { value: s.id }, nameOf(s))));
      select.addEventListener('change', () => { sectionId = select.value; });
      pickerEl = h('div', { className: 'pana-field' },
        h('label', { className: 'pana-field__label', for: pid }, t('export.whichSection')), select);
    }
    holder.append(pickerEl);
  }

  const double = h('input', { type: 'checkbox', role: 'switch', className: 'pana-switch' });
  const doubleRow = h('label', { className: 'pana-switch-field' }, double,
    h('span', { className: 'pana-switch-field__labels' },
      h('span', { className: 'pana-switch-field__label' }, t('export.double')),
      h('span', { className: 'pana-switch-field__description' }, t('export.doubleHint'))));

  const body = h('div', { className: 'export-body' },
    h('div', { className: 'pana-field', role: 'radiogroup', 'aria-labelledby': labelId },
      h('div', { className: 'pana-field__labels' }, h('span', { className: 'pana-field__label', id: labelId }, t('export.what'))),
      h('div', { className: 'pana-radio-list' }, radios)),
    holder, doubleRow);

  const go = h('button', { type: 'button', className: 'pana-button pana-button--primary', autofocus: true },
    icon('download-04', 'pana-icon pana-icon--sm'), t('export.go'));
  const cancel = h('button', { type: 'button', className: 'pana-button pana-button--secondary' }, t('common.cancel'));
  const panel = openPanel({ title: t('export.title'), body, footer: [cancel, go], t });
  cancel.addEventListener('click', () => panel.close());
  go.addEventListener('click', async () => {
    if (go.getAttribute('aria-busy') === 'true') return; // a second click while one runs
    go.setAttribute('aria-busy', 'true');
    // Let the busy state paint before the drawing holds the page.
    await new Promise((r) => setTimeout(r, 30));
    try {
      await onExport({ what, sectionId, scale: double.checked ? 2 : 1 });
      panel.close();
    } finally {
      go.removeAttribute('aria-busy');
    }
  });

  if (picker) {
    const control = window.PanaSelector.attach(picker.button, picker.items, sectionId, (v) => { sectionId = v; });
    // The Selector's list opens in <body>, which the modal panel makes inert: keep it in the panel.
    if (control?.el) panel.el.append(control.el);
  }
  function sync() { holder.hidden = what !== 'section'; }
  sync();
  setTimeout(() => go.focus(), 50);
  return panel;
}
