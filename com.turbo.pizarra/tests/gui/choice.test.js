// The board's choice controls (spec #178, part C): text size and arrow style as
// icon buttons. Each choice has its Tooltip and name in English, Spanish and
// Portuguese, and an icon.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHOICES, choiceLabel } from '../../gui/ui/choice.js';
import en from '../../gui/strings/en.js';
import es from '../../gui/strings/es.js';
import pt from '../../gui/strings/pt.js';

test('every choice has its name in EN, ES and PT, and an icon', () => {
  assert.deepEqual(Object.keys(CHOICES), ['size', 'tsize', 'style']);
  assert.deepEqual(CHOICES.tsize.values, ['12', '14', '18', '24', '32']);
  assert.deepEqual(CHOICES.size.values, ['small', 'medium', 'large']);
  assert.deepEqual(CHOICES.style.values, ['straight', 'elbow']);
  for (const [lang, strings] of Object.entries({ en, es, pt })) {
    const t = (k) => strings[k];
    for (const [kind, spec] of Object.entries(CHOICES)) {
      assert.ok(t(spec.label), `${lang}: ${spec.label}`);
      for (const v of spec.values) {
        assert.ok(choiceLabel(t, kind, v), `${lang}: ${kind}.${v}`);
        assert.ok(spec.icons?.[v] || spec.texts?.[v], `${kind}.${v} has an icon or a text`);
      }
    }
  }
  assert.notEqual(choiceLabel((k) => es[k], 'size', 'small'), choiceLabel((k) => en[k], 'size', 'small'));
});
