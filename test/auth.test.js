'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Auth } = require('../src/core/auth');
const mk = () => { const c = { t: 1e12 }; const s = { data: {}, flush() {} }; return { a: new Auth(s, () => c.t), s, c }; };

test('usuarios: crear, entrar y no guardar la contraseña', async () => {
  const { a, s } = mk(); const { account, code } = await a.create('  Mateo ', 'cuarteto-2026');
  assert.equal(account.name, 'Mateo'); assert.equal(account.root, true); assert.match(code, /^(?:[A-Z2-9]{5}-){3}[A-Z2-9]{5}$/);
  const raw = JSON.stringify(s.data); assert.ok(!raw.includes('cuarteto') && !raw.includes(code) && !raw.includes(code.replace(/-/g, '')));
  assert.equal((await a.login(account.id, 'cuarteto-2026')).id, account.id); await assert.rejects(a.login(account.id, 'otra-clave'), /no es correcta/);
  await assert.rejects(a.create('mateo', 'cuarteto-2026'), /Ya hay/); await assert.rejects(a.create('Ana', 'corta'), /8 caracteres/); await assert.rejects(a.create('Ana', '123456789'), /fácil/); await assert.rejects(a.create('\u200b ', 'cuarteto-2026'), /nombre/);
  assert.equal((await a.create('Ana', 'otra-clave-9')).account.root, false);
});
test('usuarios: frena los intentos repetidos, también en paralelo', async () => {
  const { a, c } = mk(); const { account: u } = await a.create('M', 'cuarteto-2026');
  const r = await Promise.allSettled(Array.from({ length: 8 }, () => a.login(u.id, 'mal-mal-mal'))); assert.equal(r.filter((x) => /Demasiados/.test(x.reason.message)).length, 3);
  await assert.rejects(a.login(u.id, 'cuarteto-2026'), /Demasiados/); c.t += 16000; await a.login(u.id, 'cuarteto-2026'); assert.equal(u.fails, 0);
});
test('usuarios: recuperar con el código y recordar sesión', async () => {
  const { a, c } = mk(); const { account: u, code } = await a.create('M', 'cuarteto-2026'); const t = a.remember(u);
  assert.equal(a.resume(t), u); assert.equal(a.resume(t.replace(/.$/, (x) => (x === '0' ? '1' : '0'))), null); assert.equal(a.resume('__proto__'), null);
  await assert.rejects(a.recover(u.id, 'AAAAA-AAAAA-AAAAA-AAAAA', 'clave-nueva-1'), /código/); const n = await a.recover(u.id, code.toLowerCase().replace(/-/g, ' '), 'clave-nueva-1');
  assert.notEqual(n.code, code); assert.equal(a.resume(t), null); await assert.rejects(a.login(u.id, 'cuarteto-2026')); await a.login(u.id, 'clave-nueva-1'); await assert.rejects(a.recover(u.id, code, 'clave-nueva-2'));
  const t2 = a.remember(u); c.t += 31 * 864e5; assert.equal(a.resume(t2), null); const t3 = a.remember(u); a.forget(t3); assert.equal(a.resume(t3), null);
});
