// Accounts. Cloud mode (Firebase) when configured; otherwise secure local
// accounts: passwords are never stored — only a salted PBKDF2-SHA256 hash.
import { cloud } from './cloud.js';

const USERS = 'mudhakara:users';
const SESSION = 'mudhakara:session';
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));

async function hash(password, saltB64) {
  const salt = saltB64 ? Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 210000 }, key, 256);
  return { salt: b64(salt), hash: b64(bits) };
}
const users = () => JSON.parse(localStorage.getItem(USERS) || '{}');
const saveUsers = (u) => localStorage.setItem(USERS, JSON.stringify(u));
const normEmail = (e) => String(e || '').trim().toLowerCase();

export class AuthError extends Error { constructor(code) { super(code); this.code = code; } }

export function validate({ name, email, password }, isRegister) {
  if (isRegister && (!name || name.trim().length < 2)) return 'name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail(email))) return 'email';
  if (!password || password.length < (isRegister ? 8 : 1)) return 'password';
  return null;
}

export function passwordStrength(pw = '') {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(4, s);
}

export const auth = {
  mode: cloud.enabled ? 'cloud' : 'local',
  async current() {
    if (cloud.enabled) { try { return await cloud.currentUser(); } catch (e) { console.warn(e); return null; } }
    const s = JSON.parse(localStorage.getItem(SESSION) || 'null');
    if (!s) return null;
    const u = users()[s.email];
    return u ? { uid: u.uid, email: u.email, name: u.name, cloud: false } : null;
  },
  async register(name, email, password) {
    const bad = validate({ name, email, password }, true);
    if (bad) throw new AuthError('invalid-' + bad);
    email = normEmail(email);
    if (cloud.enabled) {
      try { return await cloud.register(name.trim(), email, password); }
      catch (e) { throw new AuthError(e.code === 'auth/email-already-in-use' ? 'exists' : 'network'); }
    }
    const all = users();
    if (all[email]) throw new AuthError('exists');
    const h = await hash(password);
    const u = { uid: 'u_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16), name: name.trim(), email, ...h, created: Date.now() };
    all[email] = u;
    saveUsers(all);
    localStorage.setItem(SESSION, JSON.stringify({ email }));
    return { uid: u.uid, email, name: u.name, cloud: false };
  },
  async login(email, password) {
    email = normEmail(email);
    if (cloud.enabled) {
      try { return await cloud.login(email, password); }
      catch (e) { throw new AuthError(/invalid|wrong|not-found/.test(e.code || '') ? 'credentials' : 'network'); }
    }
    const u = users()[email];
    if (!u) throw new AuthError('credentials');
    const h = await hash(password, u.salt);
    if (h.hash !== u.hash) throw new AuthError('credentials');
    localStorage.setItem(SESSION, JSON.stringify({ email }));
    return { uid: u.uid, email, name: u.name, cloud: false };
  },
  async logout() {
    if (cloud.enabled) await cloud.logout();
    localStorage.removeItem(SESSION);
  },
  async updateName(user, name) {
    if (!cloud.enabled) {
      const all = users();
      if (all[user.email]) { all[user.email].name = name; saveUsers(all); }
    }
    user.name = name;
  },
  async changePassword(user, oldPw, newPw) {
    if (cloud.enabled) throw new AuthError('cloud-use-reset');
    if (!newPw || newPw.length < 8) throw new AuthError('invalid-password');
    const all = users();
    const u = all[user.email];
    const h = await hash(oldPw, u.salt);
    if (h.hash !== u.hash) throw new AuthError('credentials');
    Object.assign(u, await hash(newPw));
    saveUsers(all);
  },
  async deleteAccount(user) {
    if (cloud.enabled) { await cloud.deleteAccount(user.uid); return; }
    const all = users();
    delete all[user.email];
    saveUsers(all);
    localStorage.removeItem(`mudhakara:data:${user.uid}`);
    localStorage.removeItem(SESSION);
  },
};
