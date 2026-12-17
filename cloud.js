/* Google login + online storage (Firebase Auth + Firestore).
   Each user's data lives under users/{uid}/…; the Firestore rules (firestore.rules) let only that user read or write it.
   Screenshots are kept as separate docs (users/{uid}/shots/{id}) and fetched only when a trade is opened,
   so the month list loads fast and each doc stays under Firestore's 1 MB limit. */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import { initializeFirestore, collection, doc, getDocs, getDoc, setDoc, deleteDoc } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
let uid = null;

export const onUser = cb => onAuthStateChanged(auth, u => { uid = u?.uid || null; shotCache.clear(); cb(u); });
export async function login() {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, p); }
  catch (e) {
    if (e.code === 'auth/popup-blocked') return signInWithRedirect(auth, p);
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
    throw e;
  }
}
export const logout = () => signOut(auth);

const col = name => collection(db, 'users', uid, name);
const ref = (name, id) => doc(db, 'users', uid, name, id);
const newId = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());

export const store = name => ({
  all: async () => (await getDocs(col(name))).docs.map(d => d.data()),
  put: v => setDoc(ref(name, v.id), v),
  del: id => deleteDoc(ref(name, id)),
});

// ---------- screenshots ----------
const shotCache = new Map();   // shot id -> data URL
export async function getShots(t) {
  const srcs = await Promise.all((t?.shotIds || []).map(async id => {
    if (!shotCache.has(id)) { const s = await getDoc(ref('shots', id)); shotCache.set(id, s.exists() ? s.data().src : ''); }
    return shotCache.get(id);
  }));
  return srcs.filter(Boolean);
}

// Save a trade with its screenshots (data URLs, in order). Unchanged screenshots are reused,
// new ones uploaded, removed ones deleted. `prevIds` = the trade's shotIds before this edit.
export async function putTrade(t, srcs, prevIds = []) {
  const free = [...prevIds], ids = [];
  for (const src of srcs) {
    const i = free.findIndex(id => shotCache.get(id) === src);
    if (i >= 0) { ids.push(free.splice(i, 1)[0]); continue; }
    const id = newId();
    await setDoc(ref('shots', id), { id, trade: t.id, src });
    shotCache.set(id, src); ids.push(id);
  }
  t.shotIds = ids;
  delete t.shots; delete t.shot;
  await setDoc(ref('trades', t.id), t);
  await Promise.all(free.map(id => { shotCache.delete(id); return deleteDoc(ref('shots', id)); }));
}
export async function delTrade(t) {
  await Promise.all((t.shotIds || []).map(id => { shotCache.delete(id); return deleteDoc(ref('shots', id)); }));
  await deleteDoc(ref('trades', t.id));
}
