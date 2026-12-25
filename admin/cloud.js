// 後台連線 Firebase：Google 登入、審題資料、題庫和評價
import { initializeApp } from "../firebase/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "../firebase/firebase-auth.js";
import { initializeFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, query, where, serverTimestamp } from "../firebase/firebase-firestore-lite.js";

export async function config() {
  const r = await fetch(new URL("../firebase-config.js", import.meta.url), { cache: "no-cache" });
  const text = r.ok ? (await r.text()).replace(/^\s*\/\/.*$/gm, "") : "";
  const c = Object.fromEntries([...text.matchAll(/["']?(\w+)["']?\s*:\s*["']([^"']*)["']/g)].map((m) => [m[1], m[2]]));
  return c.projectId && c.apiKey ? c : null;
}

export function store(fs) {
  const all = async (q) => (await getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() }));
  return {
    reviews: () => all(collection(fs, "review")),
    set: (id, row) => setDoc(doc(fs, "review", id), row),
    update: (id, patch) => updateDoc(doc(fs, "review", id), patch),
    bank: async () => { const d = await getDoc(doc(fs, "site", "bank")); return d.exists() ? JSON.parse(d.data().json) : null; },
    saveBank: (qs) => setDoc(doc(fs, "site", "bank"), { json: JSON.stringify(qs), n: qs.length, at: serverTimestamp() }),
    stats: async () => Object.fromEntries((await all(collection(fs, "stats"))).map(({ id, n, s }) => [id, { n, s }])),
    ratings: async (id) => (await all(query(collection(fs, "ratings"), where("q", "==", id)))).map(({ score, why, at }) => ({ score, why, at: at?.toMillis() || 0 })).sort((a, b) => b.at - a.at),
  };
}

// 沒有設定檔時回傳 null。change 會在登入、登出時收到帳號或 null
export async function connect(change) {
  const c = await config();
  if (!c) return null;
  const app = initializeApp(c), auth = getAuth(app), fs = initializeFirestore(app, { ignoreUndefinedProperties: true });
  auth.languageCode = "zh-TW";
  onAuthStateChanged(auth, change);
  return {
    ...store(fs),
    login: () => signInWithPopup(auth, new GoogleAuthProvider().setCustomParameters({ prompt: "select_account" })),
    logout: () => signOut(auth),
  };
}
