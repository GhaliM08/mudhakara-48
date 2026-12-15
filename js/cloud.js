// Optional cloud backend (Firebase Auth + Firestore), loaded lazily from the
// official CDN only when js/firebase-config.js provides a config.
import { firebaseConfig } from './firebase-config.js';

const V = '11.0.2';
const CDN = `https://www.gstatic.com/firebasejs/${V}`;
let fb = null; // { auth, db, mods }

async function init() {
  if (fb || !firebaseConfig) return fb;
  const [appM, authM, fsM] = await Promise.all([
    import(`${CDN}/firebase-app.js`),
    import(`${CDN}/firebase-auth.js`),
    import(`${CDN}/firebase-firestore.js`),
  ]);
  const app = appM.initializeApp(firebaseConfig);
  fb = { auth: authM.getAuth(app), db: fsM.getFirestore(app), A: authM, F: fsM };
  return fb;
}

const toUser = (u) => u && { uid: u.uid, email: u.email, name: u.displayName || (u.email || '').split('@')[0], cloud: true };
const docRef = (uid) => fb.F.doc(fb.db, 'users', uid);

export const cloud = {
  enabled: !!firebaseConfig,
  async currentUser() {
    await init();
    await fb.auth.authStateReady?.();
    return toUser(fb.auth.currentUser);
  },
  async register(name, email, password) {
    await init();
    const cred = await fb.A.createUserWithEmailAndPassword(fb.auth, email, password);
    await fb.A.updateProfile(cred.user, { displayName: name });
    return { ...toUser(cred.user), name };
  },
  async login(email, password) {
    await init();
    const cred = await fb.A.signInWithEmailAndPassword(fb.auth, email, password);
    return toUser(cred.user);
  },
  async logout() { await init(); await fb.A.signOut(fb.auth); },
  async resetPassword(email) { await init(); await fb.A.sendPasswordResetEmail(fb.auth, email); },
  async pull(uid) {
    await init();
    const snap = await fb.F.getDoc(docRef(uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return d.state ? JSON.parse(d.state) : null;
  },
  async push(uid, data) {
    await init();
    await fb.F.setDoc(docRef(uid), { state: JSON.stringify(data), updatedAt: data.updatedAt || Date.now() });
  },
  subscribe(uid, cb) {
    if (!fb) return () => {};
    return fb.F.onSnapshot(docRef(uid), (snap) => {
      if (snap.exists() && !snap.metadata.hasPendingWrites) { try { cb(JSON.parse(snap.data().state)); } catch {} }
    });
  },
  async deleteAccount(uid) {
    await init();
    await fb.F.deleteDoc(docRef(uid));
    await fb.auth.currentUser?.delete();
  },
};
