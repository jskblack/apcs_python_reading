// 連線 Firebase：讀取後台更新的題庫和通知、送出匿名評價、讀取平均分
// 連不上時用上次讀到的題庫；都沒有時才用 questions.js 裡的
const Cloud = (() => {
const BANK = "reading-mock-bank", LIVE = ["login", "rules", "exam", "confirm", "over"];
let root = "", key = "", host = "https://firestore.googleapis.com", proof = null;
const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

// App Check：設定檔有 appCheckKey（reCAPTCHA 金鑰）時，每次連線附上一張證明，讓資料庫分辨是網站還是別的程式
// 拿不到證明時照樣連線，要不要擋由 Firebase 主控台的「強制執行」決定
function guard(c) {
  if (!c.appCheckKey || !c.appId) return;
  let box = null;
  const open = async () => {
    const [app, check] = await Promise.all([import("./firebase/firebase-app.js"), import("./firebase/firebase-app-check.js")]);
    const it = check.initializeAppCheck(app.initializeApp(c), { provider: new check.ReCaptchaEnterpriseProvider(c.appCheckKey), isTokenAutoRefreshEnabled: false });
    return () => check.getToken(it);
  };
  proof = async () => { try { box ||= open(); return (await Promise.race([box.then((get) => get()), new Promise((_, no) => setTimeout(no, 8000))])).token; } catch { return ""; } };
}

async function call(path, body, ms = 10000) {
  const pass = proof ? await proof() : "", headers = { ...(pass && { "X-Firebase-AppCheck": pass }), ...(body && { "Content-Type": "application/json" }) };
  const r = await fetch(`${host}/v1/${root}${path}${path.includes("?") ? "&" : "?"}key=${encodeURIComponent(key)}`, {
    signal: AbortSignal.timeout(ms), headers, ...(body && { method: "POST", body: JSON.stringify(body) }),
  });
  if (!r.ok) throw Object.assign(new Error(`連線失敗 ${r.status}`), { status: r.status });
  return r.json();
}

// 讀設定檔的文字，不管貼上的是哪一種寫法都能用
async function config() {
  if (!/^http/.test(document.baseURI)) return null;
  const r = await fetch("firebase-config.js", { cache: "no-cache" });
  if (!r.ok) return null;
  const text = (await r.text()).replace(/^\s*\/\/.*$/gm, "");
  return Object.fromEntries([...text.matchAll(/["']?(\w+)["']?\s*:\s*["']([^"']*)["']/g)].map((m) => [m[1], m[2]]));
}

const useBank = (qs) => { if (Array.isArray(qs) && qs.length) QUESTIONS.splice(0, QUESTIONS.length, ...qs); };
async function start() {
  try {
    const c = await config();
    if (!c?.projectId || !c.apiKey) return;
    if (c.host) host = c.host;
    root = `projects/${c.projectId}/databases/(default)/documents`; key = c.apiKey;
    guard(c);
  } catch { return; }
  // 測驗進行中重新整理時，沿用開始測驗時的題庫，避免題目剛好被下架
  const old = get(BANK);
  if (old && LIVE.includes(get("reading-mock-v2")?.step)) return useBank(old);
  try {
    const qs = JSON.parse((await call("/site/bank", null, 5000)).fields.json.stringValue);
    useBank(qs);
    try { localStorage.setItem(BANK, JSON.stringify(qs)); } catch {}
  } catch (e) { if (e.status !== 404) useBank(old); }
}

const newId = () => { const S = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"; let s = ""; while (s.length < 20) { const [b] = crypto.getRandomValues(new Uint8Array(1)); if (b < 248) s += S[b % 62]; } return s; };
// 一筆評價和該題的人數、總分一起寫入，任何一邊不成立就都不寫
function rate(q, score, why) {
  const id = newId(), n = String(score);
  return call(":commit", { writes: [
    { update: { name: `${root}/ratings/${id}`, fields: { q: { stringValue: q }, score: { integerValue: n }, ...(why && score === 1 && { why: { stringValue: why } }) } },
      updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }], currentDocument: { exists: false } },
    { update: { name: `${root}/stats/${q}`, fields: { last: { stringValue: id } } }, updateMask: { fieldPaths: ["last"] },
      updateTransforms: [{ fieldPath: "n", increment: { integerValue: "1" } }, { fieldPath: "s", increment: { integerValue: n } }] },
  ] });
}
// 回傳 { 題目代號: "3.7" }，沒有評價或評價被隱藏的題目不會出現
async function averages(ids) {
  const rows = await call(":batchGet", { documents: [...new Set(ids)].map((id) => `${root}/stats/${id}`) });
  return Object.fromEntries(rows.filter((r) => +r.found?.fields.n?.integerValue > 0 && !r.found.fields.off?.booleanValue).map(({ found: { name, fields: f } }) => [name.split("/").pop(), (+f.s.integerValue / +f.n.integerValue).toFixed(1)]));
}
// 已發布的更新通知，新的在前面。資料庫的權限規則還沒更新時當作沒有通知
async function notices() {
  const where = { fieldFilter: { field: { fieldPath: "on" }, op: "EQUAL", value: { booleanValue: true } } };
  const rows = await call(":runQuery", { structuredQuery: { from: [{ collectionId: "notices" }], where, limit: 100 } }).catch((e) => { if (e.status === 403) return []; throw e; });
  return rows.filter((r) => r.document).map(({ document: { fields: f } }) => ({ type: f.type?.stringValue, title: f.title?.stringValue, body: f.body?.stringValue, at: +f.at?.integerValue || 0 })).sort((a, b) => b.at - a.at);
}
return { start, rate, averages, notices, get on() { return !!root; }, get guarded() { return !!proof; } };
})();
// 題庫準備好才啟動畫面
Cloud.start().finally(() => { const s = document.createElement("script"); s.src = "app.js"; document.body.append(s); });
