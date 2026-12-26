'use strict';
// Usuarios de esta PC. No hay servidor: la contraseña nunca sale de acá ni se guarda, solo una huella que no se puede revertir.
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
const KDF = { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DAY = 864e5;

const derive = (secret, salt) => scrypt(String(secret).normalize('NFKC'), Buffer.from(salt, 'hex'), 32, KDF);
const seal = async (secret) => { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: (await derive(secret, salt)).toString('hex') }; };
const matches = async (secret, s) => { const a = await derive(secret, s.salt); const b = Buffer.from(s.hash, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
const cleanCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z2-9]/g, '');
const cleanName = (n) => String(n || '').normalize('NFC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 40);
const newCode = () => { let s = ''; for (let i = 0; i < 20; i++) s += ABC[crypto.randomInt(ABC.length)]; return s.match(/.{5}/g).join('-'); };

class Auth {
  // store: { data: { accounts: [] }, flush() }
  constructor(store, now = Date.now) { this.store = store; this.now = now; if (!Array.isArray(store.data.accounts)) store.data.accounts = []; this.lock = Promise.resolve(); }
  get list() { return this.store.data.accounts; }
  names() { return this.list.map((a) => ({ id: a.id, name: a.name })); }
  get(id) { const a = this.list.find((x) => x.id === id); if (!a) throw new Error('Ese usuario no existe'); return a; }
  // Un intento por vez, para que no se pueda probar en paralelo.
  one(fn) { const p = this.lock.then(fn, fn); this.lock = p.catch(() => {}); return p; }

  static check(pass) {
    const p = String(pass || '');
    if ([...p].length < 8) throw new Error('La contraseña tiene que tener al menos 8 caracteres');
    if (p.length > 200) throw new Error('La contraseña es demasiado larga');
    if (/^(.)\1+$/.test(p) || /^(?:12345678\d*|password.*|contrase[ñn]a.*|qwertyui.*)$/i.test(p)) throw new Error('Esa contraseña es muy fácil de adivinar. Probá con otra');
  }

  create(name, pass, { adopt = true } = {}) {
    return this.one(async () => {
      const n = cleanName(name); if (!n) throw new Error('Poné un nombre de usuario');
      if (this.list.length >= 20) throw new Error('Llegaste al máximo de 20 usuarios');
      if (this.list.some((a) => a.name.toLowerCase() === n.toLowerCase())) throw new Error('Ya hay un usuario con ese nombre');
      Auth.check(pass); const code = newCode();
      // El primer usuario se queda con la biblioteca que ya existía; los demás empiezan con la suya, vacía.
      const a = { id: crypto.randomBytes(8).toString('hex'), name: n, root: adopt && !this.list.length, pass: await seal(pass), rec: await seal(cleanCode(code)), fails: 0, until: 0, tokens: [], created: this.now() };
      this.list.push(a); this.store.flush(); return { account: a, code };
    });
  }

  async attempt(a, secret, sealed, wrong) {
    const left = (a.until || 0) - this.now();
    if (left > 0) throw new Error(`Demasiados intentos. Probá de nuevo en ${left > 60000 ? `${Math.ceil(left / 60000)} min` : `${Math.ceil(left / 1000)} s`}`);
    // Se anota el fallo antes de comprobar: cerrar la app no regala intentos.
    a.fails = (a.fails || 0) + 1; if (a.fails >= 5) a.until = this.now() + Math.min(15 * 60000, 15000 * 2 ** (a.fails - 5)); this.store.flush();
    if (String(secret || '').length > 200 || !(await matches(secret, sealed))) throw new Error(wrong);
    a.fails = 0; a.until = 0; this.store.flush();
  }
  login(id, pass) { return this.one(async () => { const a = this.get(id); await this.attempt(a, pass, a.pass, 'La contraseña no es correcta'); return a; }); }

  recover(id, code, pass) {
    return this.one(async () => {
      const a = this.get(id); Auth.check(pass); await this.attempt(a, cleanCode(code), a.rec, 'El código de recuperación no es correcto');
      const next = newCode(); a.pass = await seal(pass); a.rec = await seal(cleanCode(next)); a.tokens = []; this.store.flush(); return { account: a, code: next };
    });
  }
  change(id, old, pass) {
    return this.one(async () => { const a = this.get(id); Auth.check(pass); await this.attempt(a, old, a.pass, 'La contraseña actual no es correcta'); a.pass = await seal(pass); a.tokens = []; this.store.flush(); });
  }

  newRecovery(id, pass) { return this.one(async () => { const a = this.get(id); await this.attempt(a, pass, a.pass, 'La contraseña no es correcta'); const code = newCode(); a.rec = await seal(cleanCode(code)); this.store.flush(); return code; }); }

  // «Recordarme»: se guarda una llave al azar cifrada por Windows; acá solo queda su huella y vence a los 30 días.
  remember(a) { const t = crypto.randomBytes(32).toString('hex'); a.tokens = (a.tokens || []).filter((x) => x.exp > this.now()).slice(-4); a.tokens.push({ h: sha(t), exp: this.now() + 30 * DAY }); this.store.flush(); return `${a.id}.${t}`; }
  resume(token) { const m = /^([0-9a-f]{16})\.([0-9a-f]{64})$/.exec(String(token || '')); if (!m) return null; const a = this.list.find((x) => x.id === m[1]); return a && (a.tokens || []).some((x) => x.h === sha(m[2]) && x.exp > this.now()) ? a : null; }
  forget(token) { const m = /^([0-9a-f]{16})\.([0-9a-f]{64})$/.exec(String(token || '')); const a = m && this.list.find((x) => x.id === m[1]); if (a) { a.tokens = (a.tokens || []).filter((x) => x.h !== sha(m[2])); this.store.flush(); } }
}
module.exports = { Auth, cleanCode };
