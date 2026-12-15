// Central user-data store. One JSON document per user, persisted locally and
// (when cloud sync is configured) mirrored to Firestore. Every feature reads
// and writes through here so progress, results, notes and settings stay in sync.
import { cloud } from './cloud.js';

const PREFS_KEY = 'mudhakara:prefs';           // device-level prefs (theme, motion) – readable before login
const dataKey = (uid) => `mudhakara:data:${uid}`;

export const today = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function defaultData() {
  return {
    v: 1,
    settings: { theme: null, reducedMotion: false, enTranslate: false, sidebarCollapsed: false, dailyMinutes: 30, dailyXP: 50, examDefaults: { count: 20, minutes: 30 } },
    progress: {},          // lessonId(full) -> { completed, completedAt, read:[sectionIds], last, time, opened }
    attempts: [],          // quiz/exam attempts
    srs: {},               // cardId -> { ease, ivl, due, reps, lapses, last }
    wrong: {},             // questionKey -> { count, last, streak }   (streak of correct answers after being wrong)
    notes: [],             // { id, title, body, lessonKey?, color, pinned, created, updated }
    saved: [],             // saved snippets { id, lessonKey, text, src, created }
    favorites: [],         // lessonKeys
    tasks: [],             // { id, title, due, done, subjectId, created }
    goals: [],             // { id, title, period: 'daily'|'weekly', metric: 'minutes'|'lessons'|'questions'|'xp'|'custom', target, doneOn: {} }
    xp: 0,
    xpLog: [],             // { t, amount, reason }
    badges: {},            // badgeId -> ISO date
    streak: { current: 0, best: 0, last: null },
    activity: {},          // YYYY-MM-DD -> { minutes, xp, lessons, questions, correct }
    last: null,            // { route, title, at }
    updatedAt: 0,
  };
}

function merge(base, extra) {
  for (const k of Object.keys(extra || {})) {
    if (extra[k] && typeof extra[k] === 'object' && !Array.isArray(extra[k]) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) merge(base[k], extra[k]);
    else base[k] = extra[k];
  }
  return base;
}

class Store {
  constructor() {
    this.user = null;
    this.data = defaultData();
    this.listeners = new Set();
    this.prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    this._saveTimer = null;
    this._cloudTimer = null;
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(what) { this.listeners.forEach((fn) => { try { fn(what); } catch (e) { console.error(e); } }); }

  setPref(k, v) {
    this.prefs[k] = v;
    localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
  }

  async load(user) {
    this.user = user;
    const raw = localStorage.getItem(dataKey(user.uid));
    this.data = merge(defaultData(), raw ? JSON.parse(raw) : {});
    if (cloud.enabled && user.cloud) {
      try {
        const remote = await cloud.pull(user.uid);
        if (remote && (remote.updatedAt || 0) > (this.data.updatedAt || 0)) this.data = merge(defaultData(), remote);
        else if (!remote || (remote.updatedAt || 0) < (this.data.updatedAt || 0)) cloud.push(user.uid, this.data).catch(() => {});
      } catch (e) { console.warn('cloud pull failed', e); }
      this._unsub = cloud.subscribe?.(user.uid, (remote) => {
        if (remote && (remote.updatedAt || 0) > (this.data.updatedAt || 0)) { this.data = merge(defaultData(), remote); this.persistLocal(); this.emit('sync'); }
      });
    }
    // Device prefs mirror the account settings.
    if (this.data.settings.theme) this.setPref('theme', this.data.settings.theme);
    this.setPref('reducedMotion', !!this.data.settings.reducedMotion);
    this.emit('load');
  }
  unload() { this._unsub?.(); this.user = null; this.data = defaultData(); }

  persistLocal() { if (this.user) localStorage.setItem(dataKey(this.user.uid), JSON.stringify(this.data)); }

  /** Mutate data through a function, then persist + notify. */
  update(fn, what = 'data') {
    fn(this.data);
    this.data.updatedAt = Date.now();
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.persistLocal(), 120);
    if (cloud.enabled && this.user?.cloud) {
      clearTimeout(this._cloudTimer);
      this._cloudTimer = setTimeout(() => cloud.push(this.user.uid, this.data).catch((e) => console.warn('cloud push', e)), 1500);
    }
    this.emit(what);
  }
  flush() { clearTimeout(this._saveTimer); this.persistLocal(); if (cloud.enabled && this.user?.cloud) cloud.push(this.user.uid, this.data).catch(() => {}); }

  day(d = today()) { return (this.data.activity[d] ||= { minutes: 0, xp: 0, lessons: 0, questions: 0, correct: 0 }); }

  exportJSON() { return JSON.stringify({ exportedAt: new Date().toISOString(), user: { name: this.user?.name, email: this.user?.email }, data: this.data }, null, 2); }
  importJSON(text) {
    const obj = JSON.parse(text);
    const d = obj.data || obj;
    if (typeof d !== 'object' || !d.progress) throw new Error('bad file');
    this.update((x) => Object.assign(x, merge(defaultData(), d)), 'import');
  }
  resetAll() { this.update((x) => Object.assign(x, defaultData(), { settings: x.settings }), 'reset'); }
}

export const store = new Store();
window.addEventListener('beforeunload', () => store.flush());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.flush(); });
