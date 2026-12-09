// The board list tells a guest who cannot make boards whom to ask (issue #66).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeT } from '../../gui/i18n.js';
import { askAdminHint } from '../../gui/ui/list.js';

const guest = { is_admin: false, is_manager: false, admin_name: 'Juan' };

test('a guest who is not a manager is told to ask the admin, by name', () => {
  assert.equal(askAdminHint(makeT('en'), guest), 'Want to make boards? Ask Juan to make you a manager.');
  assert.equal(askAdminHint(makeT('es'), guest), '¿Quieres crear pizarras? Pide a Juan que te haga gestor.');
});

test('with no admin name yet, the hint says "your admin"', () => {
  for (const name of [null, '']) {
    assert.equal(askAdminHint(makeT('en'), { ...guest, admin_name: name }),
      'Want to make boards? Ask your admin to make you a manager.');
    assert.equal(askAdminHint(makeT('es'), { ...guest, admin_name: name }),
      '¿Quieres crear pizarras? Pide a tu admin que te haga gestor.');
  }
});

test('the admin and managers get no hint', () => {
  const t = makeT('en');
  assert.equal(askAdminHint(t, { ...guest, is_manager: true }), null);
  assert.equal(askAdminHint(t, { ...guest, is_admin: true, is_manager: true }), null);
});
