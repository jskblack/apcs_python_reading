// 後台連線 Firebase：Google 登入、審題資料、題庫、評價和更新通知
import { initializeApp } from "../firebase/firebase-app.js";
import { getAuth, setPersistence, browserSessionPersistence, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "../firebase/firebase-auth.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "../firebase/firebase-app-check.js";
import { initializeFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, runTransaction, query, where, serverTimestamp } from "../firebase/firebase-firestore-lite.js";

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
    stats: async () => Object.fromEntries((await all(collection(fs, "stats"))).map(({ id, n = 0, s = 0, off = false }) => [id, { n, s, off }])),
    // 一題的所有評價。人數或總分和實際資料對不上時（例如直接在主控台刪過）順便改正
    ratings: async (q) => {
      const ref = doc(fs, "stats", q), old = (await getDoc(ref)).data() ?? {};
      const rows = (await all(query(collection(fs, "ratings"), where("q", "==", q)))).map(({ at, editedAt, ...r }) => ({ ...r, at: at?.toMillis() || 0, editedAt: editedAt?.toMillis() || 0 })).sort((a, b) => b.at - a.at);
      const use = rows.filter((r) => !r.hidden), now = { n: use.length, s: use.reduce((a, r) => a + r.score, 0) };
      if (old.n !== undefined && (old.n !== now.n || old.s !== now.s)) await runTransaction(fs, async (t) => { const d = (await t.get(ref)).data(); if (d?.n === old.n && d.s === old.s) t.set(ref, now, { merge: true }); }).catch(() => {});
      return rows;
    },
    // 修改或隱藏一筆評價，同時更新該題的人數和總分。隱藏的不算進平均；第一次修改時留下原本的內容
    saveRating: (id, patch) => runTransaction(fs, async (t) => {
      const ref = doc(fs, "ratings", id), d = await t.get(ref);
      if (!d.exists()) throw new Error("這筆評價已經刪除");
      const a = d.data(), b = { ...a, ...patch }, st = doc(fs, "stats", a.q), { n = 0, s = 0 } = (await t.get(st)).data() ?? {}, k = (r) => (r.hidden ? 0 : 1);
      t.update(ref, { ...patch, ...("score" in patch && { editedAt: serverTimestamp(), ...(!a.old && { old: { score: a.score, why: a.why ?? "" } }) }) });
      t.set(st, { n: Math.max(0, n + k(b) - k(a)), s: Math.max(0, s + k(b) * b.score - k(a) * a.score) }, { merge: true });
    }),
    // 備份用：所有評價的原始資料
    allRatings: async () => (await all(collection(fs, "ratings"))).map(({ at, editedAt, ...r }) => ({ ...r, at: at?.toMillis() || 0, ...(editedAt && { editedAt: editedAt.toMillis() }) })),
    // 整題的評價要不要給學生看
    showStats: (q, on) => setDoc(doc(fs, "stats", q), { off: !on }, { merge: true }),
    notices: async () => (await all(collection(fs, "notices"))).sort((a, b) => (b.at || b.updatedAt) - (a.at || a.updatedAt)),
    saveNotice: async (id, row) => (id ? setDoc(doc(fs, "notices", id), row) : addDoc(collection(fs, "notices"), row)),
    dropNotice: (id) => deleteDoc(doc(fs, "notices", id)),
  };
}

// 沒有設定檔時回傳 null。change 會在登入、登出時收到帳號或 null
export async function connect(change) {
  const c = await config();
  if (!c) return null;
  const app = initializeApp(c);
  if (c.appCheckKey) initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(c.appCheckKey), isTokenAutoRefreshEnabled: true });
  const auth = getAuth(app), fs = initializeFirestore(app, { ignoreUndefinedProperties: true });
  auth.languageCode = "zh-TW";
  // 登入只留在這個分頁，關掉就登出。之前長期保留的登入也會在這裡移掉
  await setPersistence(auth, browserSessionPersistence);
  onAuthStateChanged(auth, change);
  return {
    ...store(fs),
    login: () => signInWithPopup(auth, new GoogleAuthProvider().setCustomParameters({ prompt: "select_account" })),
    logout: () => signOut(auth),
  };
}
