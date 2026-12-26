import { connect } from "./cloud.js";

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const L = "ABCDE", LV = { basic: "一般", hard: "困難", complex: "複雜" }, ST = { pending: "待審", approved: "使用中", rejected: "退回", removed: "已下架" };
// 只收這些欄位，匯出時照這個順序寫進 questions.js
const FIELDS = ["id", "level", "group", "topic", "stem", "figure", "code", "options", "answer", "explanation", "note", "source", "run", "input"];

// 題目還沒載入完之前不能匯入，不然比對不到重複的題目
$("#in").disabled = true;
let db, rows = {}, order = [], cur = null, edit = null, form = null, busy = false, drafts = {}, stats = {}, details = {};
const wait = (t) => { $("#one").innerHTML = `<p class="wait">${esc(t)}</p>`; };

function counts() {
  const n = { pending: 0, approved: 0, rejected: 0, removed: 0 };
  for (const r of Object.values(rows)) n[r.status] !== undefined && n[r.status]++;
  $("#count").textContent = `待審 ${n.pending} 題，使用中 ${n.approved} 題，退回 ${n.rejected} 題，已下架 ${n.removed} 題`;
  const b = build(), k = b.add + b.mod + b.off; $("#out").textContent = k ? `更新網站題庫（${k}）` : "更新網站題庫";
}
// ---------- 評價 ----------
const avg = (id) => (stats[id]?.n ? stats[id].s / stats[id].n : null);
const day = (t) => { const d = new Date(t); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };
const when = (t) => { const d = new Date(t), p = (n) => String(n).padStart(2, "0"); return t ? `${day(t)} ${p(d.getHours())}:${p(d.getMinutes())}` : "沒有時間"; };
const failed = (e) => (/permission-denied/.test(e?.code) ? "沒有權限，請更新 Firebase 的權限規則" : "儲存失敗，請重試");
// 平均和人數一開始就有；各分數的人數和原因等打開題目時才讀
let raw = "";
async function rated(id) {
  const box = $("#rated"); if (!box) return;
  if (!stats[id]) { box.innerHTML = "<h2>學生評價</h2><p>沒有評價</p>"; return; }
  const head = (n, a) => `<h2>學生評價</h2><p>${n ? `<b class="big">${a.toFixed(1)}</b>　` : ""}${n} 人評價${stats[id].off ? `　<span class="tag removed">學生看不到</span>` : ""}</p>`;
  box.innerHTML = head(stats[id].n, avg(id)) + `<p class="wait2">載入中</p>`;
  try {
    const every = (details[id] ||= await db.ratings(id)); if (cur !== id || !box.isConnected) return;
    const all = every.filter((r) => !r.hidden), sum = all.reduce((a, r) => a + r.score, 0), why = all.filter((r) => r.why && r.score === 1);
    stats[id] = { ...stats[id], n: all.length, s: sum }; list();
    if (!every.length) { box.innerHTML = "<h2>學生評價</h2><p>沒有評價</p>"; return; }
    box.innerHTML = head(all.length, sum / all.length) + `<ul class="bars">${[5, 4, 3, 2, 1].map((k) => { const c = all.filter((r) => r.score === k).length; return `<li><span>${k} 分</span><i><u style="width:${(c * 100) / all.length}%"></u></i><span>${c} 人</span></li>`; }).join("")}</ul>
      ${why.length ? `<h3>1 分的原因</h3><ul class="whys">${why.map((r) => `<li><p>${esc(r.why)}</p><small>${day(r.at)}</small></li>`).join("")}</ul>` : ""}
      <p class="rbar"><button class="raw-btn" aria-expanded="${raw === id}">${raw === id ? "收起原始資料" : `顯示原始資料（${every.length}）`}</button><button class="off-btn">${stats[id].off ? "恢復這題評價" : "隱藏這題評價"}</button><span role="status" class="rsay"></span></p>${raw === id ? `<ul class="raws">${every.map((r, i) => rawRow(r, i)).join("")}</ul>` : ""}`;
    box.querySelector(".raw-btn").onclick = () => { raw = raw === id ? "" : id; rated(id); };
    const run = async (job, el) => { const bs = [...box.querySelectorAll("button")]; bs.forEach((b) => { b.disabled = true; }); el.textContent = "儲存中"; try { await job(); if (cur === id && box.isConnected) await rated(id); } catch (e) { bs.forEach((b) => { b.disabled = false; }); el.textContent = failed(e); } };
    box.querySelector(".off-btn").onclick = () => run(async () => { const off = !stats[id].off; await db.showStats(id, !off); stats[id].off = off; }, box.querySelector(".rsay"));
    box.querySelectorAll(".raws>li").forEach((li, i) => {
      const r = every[i], save = (patch, el) => run(async () => { await db.saveRating(r.id, patch); delete details[id]; }, el);
      li.querySelector(".hide").onclick = () => save({ hidden: !r.hidden }, li.querySelector(".top [role=status]"));
      li.querySelector(".fix").onclick = (e) => {
        if (li.querySelector("form")) return; e.target.disabled = true;
        const f = document.createElement("form");
        f.innerHTML = `<label>分數<select>${[1, 2, 3, 4, 5].map((n) => `<option>${n}</option>`).join("")}</select></label><label>原因<textarea rows="2" maxlength="300"></textarea></label><p class="btns"><button>儲存</button><button type="button">取消</button><span role="status"></span></p>`;
        const [sel, txt, , no] = f.elements, say = f.querySelector("[role=status]"); sel.value = r.score; txt.value = r.why ?? "";
        no.onclick = () => { f.remove(); e.target.disabled = false; };
        f.onsubmit = (x) => { x.preventDefault(); const score = +sel.value, why = txt.value.trim(); if (score < 2 && !why) { say.textContent = "1 分要填原因"; return txt.focus(); } if (score === r.score && why === (r.why ?? "")) return no.onclick(); save({ score, why }, say); };
        li.append(f); sel.focus();
      };
    });
  } catch { const w = box.querySelector(".wait2"); if (w) w.textContent = "評價內容載入失敗"; }
}
const rawRow = (r) => `<li class="${r.hidden ? "gone" : ""}"><div class="top"><b>${r.score} 分</b><span>${when(r.at)}</span>${r.hidden ? `<span class="tag removed">已隱藏</span>` : ""}<span role="status"></span><span class="btns"><button class="fix">編輯</button><button class="hide">${r.hidden ? "恢復" : "隱藏"}</button></span></div>${r.why ? `<p>${esc(r.why)}</p>` : ""}
  ${r.old ? `<small>原始內容：${r.old.score} 分${r.old.why ? `，${esc(r.old.why)}` : ""}（${when(r.editedAt)} 修改）</small>` : ""}<small>編號 ${esc(r.id)}</small></li>`;
const hit = ({ q }, w) => [q.id, q.topic, q.stem, q.source, q.code].join("\n").toLowerCase().includes(w);
const shown = () => { const st = $("#fs").value, lv = $("#fl").value, w = $("#fq").value.trim().toLowerCase(); return order.filter((id) => (!st || rows[id].status === st) && (!lv || rows[id].q.level === lv) && (!w || hit(rows[id], w))).sort((a, b) => ($("#fo").value ? (avg(a) ?? 9) - (avg(b) ?? 9) : 0)); };
// 題庫裡的題目平常不存進資料庫；修改或下架時才寫一筆，之後以那一筆為準
const merge = (docs) => { rows = Object.fromEntries(QUESTIONS.map((q) => [q.id, { q, status: "approved", bank: true }])); Object.assign(rows, docs); order = Object.keys(rows).sort(); };
function list() {
  const ids = shown();
  $("#list").innerHTML = ids.length ? ids.map((id) => {
    const { q, status } = rows[id];
    return `<li><button data-id="${esc(id)}" ${id === cur ? 'aria-current="true"' : ""}>${esc(id)}　${esc(q.topic || "無考點")}<small>${esc(LV[q.level] || "未分類")}，${esc(ST[status])}${q.group ? `，題組 ${esc(q.group)}` : ""}${stats[id]?.n ? `，評價 ${avg(id).toFixed(1)}（${stats[id].n} 人）${stats[id].off ? "，已隱藏" : ""}` : ""}</small></button></li>`;
  }).join("") : `<li><p>沒有符合的題目</p></li>`;
}

function show(id) {
  if (busy) return;
  cur = id; edit = null; form = null; list();
  const r = rows[id];
  if (!r) return wait(shown().length ? "未選擇題目" : $("#fs").value === "pending" ? "沒有待審的題目" : "沒有符合的題目");
  const q = r.q, mate = q.group && order.find((x) => x !== id && rows[x].q.group === q.group), btn = (c, t) => `<button class="${c}">${t}</button>`;
  $("#one").innerHTML = `<div class="bar"><h1>${esc(id)}　${esc(q.topic)}</h1><span class="tag">${esc(LV[q.level] || "未分類")}</span><span class="tag ${esc(r.status)}">${esc(ST[r.status])}</span>${q.group ? `<span class="tag">題組 ${esc(q.group)}</span>` : ""}${mate ? `<button class="mate">同組 ${esc(mate)}</button>` : ""}</div>
    <div class="act">${{ pending: btn("yes", "通過") + btn("no", "退回"), rejected: btn("yes", "通過") + btn("undo", "改回待審"), approved: btn("off", "下架") + (r.bank ? "" : btn("undo", "改回待審")), removed: btn("yes", "重新上架") }[r.status]}<button class="edit-btn">修改題目</button><span role="status" id="msg"></span></div>
    ${r.why ? `<p class="warn">${esc(r.why)}</p>` : ""}
    <div class="cols"><div><div class="q"><p>${esc(q.stem)}</p>${q.figure ? `<pre class="fig">${esc(q.figure)}</pre>` : ""}${q.code ? `<pre>${esc(q.code)}</pre>` : ""}
      <ol class="opts done">${(q.options || []).map((o, i) => `<li class="${L[i] === q.answer ? "right" : ""}"><b>(${L[i]})</b><span>${esc(o)}</span>${L[i] === q.answer ? "<em>正確答案</em>" : ""}</li>`).join("")}</ol></div></div>
      <div><div class="why"><h3>解法</h3><p>${esc(q.explanation || "無")}</p><h3>注意</h3><p>${esc(q.note || "無")}</p>${q.source ? `<p class="from">來源：${esc(q.source)}</p>` : ""}</div>
      <label class="memo">審題備註<textarea id="memo" rows="3"></textarea></label></div></div>
    <div id="rated"></div><h2>Python 直譯器</h2><div id="run"></div>`;
  rated(id);
  $("#memo").value = drafts[id] ?? r.memo ?? "";
  $("#memo").oninput = (e) => { drafts[id] = e.target.value; };
  $("#one").scrollTop = 0;
  Runner.mount($("#run"), { code: q.run || q.code || "", stdin: q.input || "" });
  const on = (c, f) => { const b = $(`.act .${c}`); if (b) b.onclick = f; };
  on("yes", () => decide("approved"));
  on("off", () => decide("removed"));
  on("undo", () => decide("pending"));
  on("no", () => { if (!$("#memo").value.trim()) { $("#msg").textContent = "尚未填寫退回原因"; $("#memo").focus(); return; } decide("rejected"); });
  if (mate) $(".mate").onclick = () => show(mate);
  $(".edit-btn").onclick = editor;
}

async function write(id, patch, done) {
  const say = (t) => { const el = $("#msg"); if (el) el.textContent = t; };
  if (busy) return;
  busy = true; say("儲存中");
  document.querySelectorAll(".act button").forEach((b) => { b.disabled = true; });
  try {
    const { bank, ...row } = rows[id], at = { ...patch, updatedAt: Date.now() };
    await (bank ? db.set(id, { memo: "", why: "", ...row, ...at }) : db.update(id, at));
    rows[id] = { ...row, ...patch }; busy = false; counts(); done();
  } catch {
    busy = false; say("儲存失敗，請重試");
    document.querySelectorAll(".act button").forEach((b) => { b.disabled = false; });
  }
}
function decide(status) {
  const id = cur, ids = shown(), at = ids.indexOf(id), memo = $("#memo").value.trim();
  write(id, { status, memo }, () => { delete drafts[id]; const left = shown(); show(left.includes(id) ? ids[at + 1] ?? id : left[at] ?? left[at - 1] ?? null); });
}

function editor(from) {
  const id = cur, q = from?.id ? from : rows[id].q, area = (k, t, n, mono) => `<label>${t}<textarea id="e-${k}" rows="${n}" class="${mono ? "mono" : ""}" ${mono ? 'spellcheck="false" wrap="off"' : ""}></textarea></label>`;
  edit = id;
  $("#one").innerHTML = `<div class="bar"><h1>修改 ${esc(id)}</h1></div><div class="act"><button class="yes" id="esave">儲存修改</button><button id="ecancel">取消</button><span role="status" id="msg"></span></div><div id="rated"></div>
    <div class="form"><div class="trio"><label>難度<select id="e-level">${Object.entries(LV).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label><label>考點<input id="e-topic"></label><label>正確答案<select id="e-answer"></select></label><label>題組（選填）<input id="e-group"></label></div>
    ${area("stem", "題目", 4)}${area("figure", "圖形", 3, 1)}${area("code", "程式碼", 14, 1)}
    <div id="opts"></div><p class="btns"><button id="oadd">新增選項</button><button id="odel">刪除最後一個選項</button></p>
    ${area("explanation", "解法", 7)}${area("note", "注意", 4)}${area("run", "直譯器程式（選填）", 8, 1)}${area("input", "輸入資料（選填）", 2, 1)}</div>`;
  rated(id);
  const keys = ["level", "group", "topic", "stem", "figure", "code", "explanation", "note", "run", "input"];
  keys.forEach((k) => { $(`#e-${k}`).value = q[k] ?? (k === "level" ? "complex" : ""); });
  let opts = [...(q.options || [])];
  const letters = (v) => { $("#e-answer").innerHTML = opts.map((_, i) => `<option>${L[i]}</option>`).join(""); $("#e-answer").value = L.slice(0, opts.length).includes(v) ? v : "A"; };
  const drawOpts = (v) => { $("#opts").innerHTML = opts.map((_, i) => `<label>選項 ${L[i]}<textarea rows="2" class="mono" id="o-${i}" spellcheck="false"></textarea></label>`).join(""); opts.forEach((o, i) => { $(`#o-${i}`).value = o; }); letters(v); $("#oadd").disabled = opts.length >= 5; $("#odel").disabled = opts.length <= 2; };
  const grab = () => { opts = opts.map((_, i) => $(`#o-${i}`).value); };
  drawOpts(q.answer);
  $("#oadd").onclick = () => { grab(); opts.push(""); drawOpts($("#e-answer").value); $(`#o-${opts.length - 1}`).focus(); };
  $("#odel").onclick = () => { grab(); opts.pop(); drawOpts($("#e-answer").value); };
  form = () => { grab(); const out = { ...q, id, options: [...opts], answer: $("#e-answer").value }; keys.forEach((k) => { out[k] = $(`#e-${k}`).value; }); return out; };
  $("#ecancel").onclick = () => show(id);
  $("#esave").onclick = () => {
    const n = form(); n.options = n.options.map((o) => o.replace(/\s+$/, ""));
    const bad = !n.stem.trim() ? "題目不能空白" : n.options.some((o) => !o.trim()) ? "每個選項都要有內容" : new Set(n.options).size < n.options.length ? "有兩個選項一樣" : (n.group = n.group.trim()) && order.filter((x) => x !== id && rows[x].q.group === n.group).length > 1 ? "一個題組最多兩題" : "";
    if (bad) { $("#msg").textContent = bad; return; }
    ["figure", "run", "input", "group"].forEach((k) => { if (!n[k].trim()) n[k] = ""; });
    write(id, { q: n }, () => show(id));
  };
}

// ---------- 匯出 ----------
function build() {
  const live = new Map(QUESTIONS.map((q) => [q.id, q])), use = [...live.keys(), ...order.filter((id) => !live.has(id))].filter((id) => rows[id].status === "approved");
  const add = use.filter((id) => !live.has(id)).length, off = live.size - (use.length - add), pick = (q) => JSON.stringify(FIELDS.map((k) => q[k] || "")), mod = use.filter((id) => live.has(id) && pick(rows[id].q) !== pick(live.get(id))).length;
  const all = use.map((id) => rows[id].q).map((q) => Object.fromEntries(FIELDS.filter((k) => q[k] !== undefined && q[k] !== "").map((k) => [k, q[k]])));
  return { all, n: all.length, add, mod, off, text: `// 題庫：由審題後台匯出。每一行是一題
// id 代號、level 難度（basic 一般、hard 困難、complex 複雜）、group 題組（同名的兩題會一起出現）、topic 考點、stem 題目、figure 圖形、code 程式碼
// run 直譯器帶入的程式、input 輸入資料、options 選項、answer 答案、explanation 解法與邏輯、note 計算時要注意、source 來源
const QUESTIONS = [
${all.map((q) => JSON.stringify(q)).join(",\n")}
];
` };
}
// 不壓縮的 zip，只裝一個檔案
function zip(name, text) {
  const enc = new TextEncoder(), nm = enc.encode(name), data = enc.encode(text);
  let c = ~0; for (const b of data) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; }
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const pack = (...f) => { const v = new DataView(new ArrayBuffer(f.reduce((a, [, s]) => a + s, 0))); let p = 0; for (const [x, s] of f) { s === 2 ? v.setUint16(p, x, true) : v.setUint32(p, x >>> 0, true); p += s; } return new Uint8Array(v.buffer); };
  const base = [[20, 2], [0x800, 2], [0, 2], [time, 2], [date, 2], [~c, 4], [data.length, 4], [data.length, 4], [nm.length, 2], [0, 2]];
  const head = pack([0x04034b50, 4], ...base), dir = pack([0x02014b50, 4], [20, 2], ...base, [0, 2], [0, 2], [0, 2], [0, 4], [0, 4]);
  const at = head.length + nm.length + data.length;
  return new Blob([head, nm, data, dir, nm, pack([0x06054b50, 4], [0, 2], [0, 2], [1, 2], [1, 2], [dir.length + nm.length, 4], [at, 4], [0, 2])]);
}

// ---------- 匯入 ----------
// 題目檔是 JSON：{ "questions": [ {題目}, … ] }，或直接是題目的陣列。欄位和 questions.js 相同
const same = (q) => JSON.stringify([q.stem, q.code, q.options].map((v) => String(v ?? "").replace(/\s+/g, " ").trim()));
// 程式骨架：變數、數字、字串都換成同一個符號，用來找出只換數字的題目
const WORDS = new Set("and as break continue def elif else False for from global if import in is lambda not or pass return True while None print range len int str input append pop sum max min abs sorted sort ord chr list float".split(" "));
const skeleton = (code) => String(code ?? "").replace(/#.*$/gm, "").replace(/'[^'\n]*'|"[^"\n]*"/g, "0").replace(/[A-Za-z_]\w*/g, (w) => (WORDS.has(w) ? w : "v")).replace(/\d+(\.\d+)?/g, "0").replace(/(-?0\s*,\s*)+-?0/g, "0").replace(/[ \t]+/g, " ").trim();
function check(text) {
  const data = JSON.parse(text.replace(/^\ufeff/, "")), src = Array.isArray(data) ? data : data?.questions;
  if (!Array.isArray(src)) throw 0;
  const have = Object.values(rows).map((r) => r.q), ids = new Set(have.map((q) => q.id)), seen = new Set(have.map(same));
  let top = Math.max(0, ...[...ids, ...src.map((q) => q?.id)].map((id) => +(/^X(\d{1,6})$/.exec(id)?.[1] ?? 0)));
  const bones = new Map(have.filter((q) => q.code).map((q) => [skeleton(q.code), q])), used = new Map(), rename = new Map();
  have.forEach((q) => { if (q.group) used.set(q.group, 2); });
  const good = [], bad = []; let dup = 0, renamed = 0;
  src.forEach((raw, i) => {
    const q = {}, str = (k) => (typeof raw?.[k] === "string" ? raw[k] : "");
    FIELDS.forEach((k) => { q[k] = str(k); });
    q.options = Array.isArray(raw?.options) ? raw.options.map(String) : []; q.answer = q.answer.trim().toUpperCase();
    const why = !q.stem.trim() ? "沒有題目" : q.options.length < 2 || q.options.length > 5 ? "選項要有 2 到 5 個" : q.options.some((o) => !o.trim()) ? "有空白的選項" : new Set(q.options).size < q.options.length ? "有兩個選項一樣"
      : q.answer.length !== 1 || !L.slice(0, q.options.length).includes(q.answer) ? "答案不在選項裡" : !LV[q.level] ? "難度錯誤" : "";
    if (why) { bad.push(`第 ${i + 1} 題${q.id ? `（${q.id}）` : ""}：${why}`); return; }
    if (seen.has(same(q))) { dup++; return; }
    // 同組的另一題已經在後台時，讓這題補進原本的題組
    const mates = q.group ? have.filter((h) => h.group === q.group.trim()) : [], join = mates.length === 1 && skeleton(mates[0].code) === skeleton(q.code);
    if (join && !rename.has(q.group.trim())) { rename.set(q.group.trim(), q.group.trim()); used.set(q.group.trim(), 1); }
    const twin = q.code && bones.get(skeleton(q.code));
    if (twin && !join && !(q.group && twin.from === q.group)) { bad.push(`第 ${i + 1} 題${q.id ? `（${q.id}）` : ""}：程式結構和 ${twin.id} 相同`); return; }
    seen.add(same(q));
    if (q.group) {
      const g = q.group.trim();
      if (!rename.has(g)) { let k = g, m = 1; while (used.has(k)) k = `${g}-${++m}`; rename.set(g, k); used.set(k, 0); }
      q.group = rename.get(g);
      if (used.get(q.group) >= 2) { bad.push(`第 ${i + 1} 題：一個題組最多兩題`); return; }
      used.set(q.group, used.get(q.group) + 1);
    }
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(q.id) || ids.has(q.id)) { if (q.id) renamed++; q.id = `X${String(++top).padStart(3, "0")}`; }
    ids.add(q.id); good.push(q); whys[q.id] = str("why"); if (q.code) bones.set(skeleton(q.code), { id: q.id, from: raw.group || "" });
  });
  return { good, bad, dup, renamed };
}
let batch = [], importing = false, whys = {};
const isay = (t, bad = []) => { $("#isay").textContent = t; $("#ibad").innerHTML = bad.map((b) => `<li>${esc(b)}</li>`).join(""); $("#igo").disabled = !batch.length; };
$("#in").onclick = () => { batch = []; $("#ifile").value = ""; isay(""); $("#idlg").showModal(); };
$("#ix").onclick = () => $("#idlg").close();
$("#idlg").addEventListener("cancel", (e) => { if (importing) e.preventDefault(); });
$("#ifile").onchange = async (e) => {
  const f = e.target.files[0]; batch = []; if (!f) return isay("");
  try {
    const r = check(await f.text()); batch = r.good;
    isay([`可匯入 ${r.good.length} 題`, r.dup ? `重複 ${r.dup} 題` : "", r.renamed ? `${r.renamed} 題更換代號` : "", r.bad.length ? `${r.bad.length} 題格式錯誤` : ""].filter(Boolean).join("，"), r.bad);
  } catch { isay("檔案格式錯誤"); }
};
$("#igo").onclick = async () => {
  const all = batch.length, btns = ["#igo", "#ix", "#ifile"].map($);
  importing = true; btns.forEach((b) => { b.disabled = true; });
  while (batch.length) {
    const q = batch[0]; let ok = false;
    for (let t = 0; t < 5 && !ok; t++) {
      try { await db.set(q.id, { q, status: "pending", why: whys[q.id] || "", memo: "", updatedAt: Date.now() }); ok = true; } catch { await new Promise((r) => setTimeout(r, 1500 * (t + 1))); }
    }
    if (!ok) break;
    rows[q.id] = { q, status: "pending", why: whys[q.id] || "", memo: "" }; batch.shift(); isay(`匯入中，${all - batch.length} / ${all} 題`); $("#igo").disabled = true;
  }
  importing = false; btns.forEach((b) => { b.disabled = false; }); $("#ifile").value = "";
  order = Object.keys(rows).sort(); counts(); list(); if (!cur && !edit) show(shown()[0] ?? null);
  isay(batch.length ? `已匯入 ${all - batch.length} 題，${batch.length} 題失敗，請重試` : `已匯入 ${all} 題`);
};

$("#out").onclick = () => { const b = build(); $("#dsay").textContent = `共 ${b.n} 題，新增 ${b.add} 題，修改 ${b.mod} 題，下架 ${b.off} 題`; $("#dmsg").textContent = ""; $("#tell").hidden = true; $("#pub").disabled = !b.n; $("#dlg").showModal(); };
$("#dx").onclick = () => $("#dlg").close();
$("#pub").onclick = async () => {
  const b = build(); $("#pub").disabled = true; $("#dmsg").textContent = "更新中";
  try {
    await db.saveBank(b.all);
    QUESTIONS.splice(0, QUESTIONS.length, ...b.all); counts();
    $("#dmsg").textContent = `已更新，學生網站現在有 ${b.n} 題`;
    const what = [[b.add, "新增"], [b.mod, "修改"], [b.off, "下架"]].filter((x) => x[0]).map(([n, t]) => `${t} ${n} 題`);
    $("#tell").hidden = !what.length;
    $("#tell").onclick = () => { $("#dlg").close(); $("#ndlg").showModal(); noteForm({ type: "bank", title: "題庫更新", body: `${what.join("，")}，題庫共 ${b.n} 題。` }); };
  } catch { $("#dmsg").textContent = "更新失敗，請重試"; $("#pub").disabled = false; }
};
const saveFile = (blob, name) => { const a = document.createElement("a"), url = URL.createObjectURL(blob); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000); };
$("#dl").onclick = () => {
  saveFile(zip("questions.js", build().text), "questions.zip");
  $("#dmsg").textContent = "已下載";
};

// ---------- 備份 ----------
// 備份是一個 JSON（放在 zip 裡）：questions 是學生網站的題庫，review、ratings、stats、notices 是資料庫的內容
const MARK = "apcs-reading-backup", bsay = (t) => { $("#bsay").textContent = t; }, bbusy = (on) => { restoring = on; ["#bget", "#bfile", "#bx", "#bgo", "#bno"].forEach((k) => { $(k).disabled = on; }); };
let restoring = false, plan = null;
$("#bak").onclick = () => { plan = null; $("#bask").hidden = true; $("#bfile").value = ""; bsay(""); $("#bdlg").showModal(); };
$("#bx").onclick = () => $("#bdlg").close();
$("#bdlg").addEventListener("cancel", (e) => { if (restoring) e.preventDefault(); });
$("#bget").onclick = async () => {
  bbusy(true); bsay("讀取中");
  try {
    const [review, bank, ratings, st, notices] = await Promise.all([db.reviews(), db.bank(), db.allRatings(), db.stats(), db.notices().catch(() => [])]);
    const d = new Date(), p = (n) => String(n).padStart(2, "0"), name = `審題後台備份_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
    const questions = bank ?? QUESTIONS;
    saveFile(zip(`${name}.json`, JSON.stringify({ kind: MARK, at: d.getTime(), questions, review, ratings, stats: st, notices }, null, 1)), `${name}.zip`);
    bsay(`已下載：題庫 ${questions.length} 題，審題資料 ${review.length} 筆，評價 ${ratings.length} 筆，通知 ${notices.length} 則`);
  } catch { bsay("備份失敗，請重試"); }
  bbusy(false);
};
// 只讀本系統產生的 zip（一個檔案、不壓縮），解壓縮後的 .json 也可以
async function unpack(file) {
  const b = new Uint8Array(await file.arrayBuffer()), v = new DataView(b.buffer);
  let part = b;
  if (b.length > 30 && v.getUint32(0, true) === 0x04034b50) { if (v.getUint16(8, true) !== 0) throw 0; const at = 30 + v.getUint16(26, true) + v.getUint16(28, true); part = b.subarray(at, at + v.getUint32(18, true)); }
  const d = JSON.parse(new TextDecoder().decode(part).replace(/^\ufeff/, "")), ok = (id) => /^[A-Za-z0-9_-]{1,40}$/.test(id);
  if (d?.kind !== MARK || !Array.isArray(d.questions) || !d.questions.length || !Array.isArray(d.review) || !Array.isArray(d.notices)) throw 0;
  if (d.questions.some((q) => !ok(q?.id) || !q.stem || !Array.isArray(q.options)) || d.review.some((r) => !ok(r?.id) || r.q?.id !== r.id) || d.notices.some((n) => !ok(n?.id))) throw 0;
  return d;
}
$("#bfile").onchange = async (e) => {
  const f = e.target.files[0]; plan = null; $("#bask").hidden = true; if (!f) return bsay("");
  try { plan = await unpack(f); } catch { return bsay("這不是審題後台的備份檔"); }
  bsay(`${when(plan.at)} 的備份：題庫 ${plan.questions.length} 題，審題資料 ${plan.review.length} 筆，通知 ${plan.notices.length} 則\n學生網站的題庫會換成這一份，同代號的審題資料和通知會蓋掉。評價不會還原。`);
  $("#bask").hidden = false; $("#bno").focus();
};
$("#bno").onclick = () => { plan = null; $("#bask").hidden = true; $("#bfile").value = ""; bsay(""); };
$("#bgo").onclick = async () => {
  const jobs = [...plan.review.map(({ id, ...r }) => () => db.set(id, r)), ...plan.notices.map(({ id, ...n }) => () => db.saveNotice(id, n)), () => db.saveBank(plan.questions)], all = jobs.length;
  bbusy(true);
  try {
    while (jobs.length > 1) { bsay(`還原中，${all - jobs.length} / ${all}`); await Promise.all(jobs.splice(0, Math.min(8, jobs.length - 1)).map((j) => j())); }
    await jobs[0](); // 題庫最後才換，前面失敗時學生網站不受影響
    $("#bdlg").close(); await load();
  } catch (e) { bsay(/permission-denied/.test(e?.code) ? failed(e) : "還原沒有完成，請重試"); }
  bbusy(false);
};

// ---------- 更新通知 ----------
const KINDS = { bank: "題庫更新", new: "新功能", main: "重要消息" }, KEYS = ["type", "title", "body", "on", "at"];
let writing = false;
async function noteList(msg = "") {
  const box = $("#nbox"); writing = false; box.innerHTML = "<p>載入中</p>";
  let all;
  try { all = await db.notices(); } catch (e) { box.innerHTML = `<p role="alert">${/permission-denied/.test(e?.code) ? "沒有權限，請更新 Firebase 的權限規則" : "載入失敗"}</p><p class="btns"><button>關閉</button></p>`; box.querySelector("button").onclick = () => $("#ndlg").close(); return; }
  box.innerHTML = `<p class="btns"><button id="nadd">新增通知</button><button id="nx">關閉</button></p><p id="nmsg" role="status">${esc(msg)}</p>${all.length ? `<ul>${all.map((r) => `<li><span class="tag ${r.on ? "approved" : "removed"}">${r.on ? "已發布" : r.at ? "已下架" : "草稿"}</span> <span class="tag">${KINDS[r.type] || KINDS.main}</span> ${r.at ? `<small>${when(r.at)} 發布</small>` : ""}<h3>${esc(r.title)}</h3>${r.body ? `<p>${esc(r.body)}</p>` : ""}
    <p class="btns"><button class="n-edit">編輯</button><button class="n-on">${r.on ? "下架" : "發布"}</button><button class="n-del">刪除</button></p></li>`).join("")}</ul>` : "<p>沒有通知</p>"}`;
  $("#nadd").onclick = () => noteForm({}); $("#nx").onclick = () => $("#ndlg").close();
  const run = async (job, done) => { box.querySelectorAll("button").forEach((b) => { b.disabled = true; }); $("#nmsg").textContent = "儲存中"; try { await job(); await noteList(done); } catch (e) { box.querySelectorAll("button").forEach((b) => { b.disabled = false; }); $("#nmsg").textContent = failed(e); } };
  box.querySelectorAll("li").forEach((li, i) => {
    const r = all[i], on = (c, f) => { li.querySelector(c).onclick = f; };
    on(".n-edit", () => noteForm(r));
    on(".n-on", () => run(() => saveNote(r, { on: !r.on }), r.on ? "已下架" : "已發布"));
    on(".n-del", (e) => { if (e.target.dataset.sure) return run(() => db.dropNotice(r.id), "已刪除"); e.target.dataset.sure = 1; e.target.textContent = "確定刪除"; });
  });
}
// 每次發布都用當下的時間，學生的按鈕才會出現新通知的紅點
const saveNote = (r, patch) => { const n = { type: "main", title: "", body: "", on: false, at: 0, ...r, ...patch }; if (n.on && !r.on) n.at = Date.now(); return db.saveNotice(r.id || null, { ...Object.fromEntries(KEYS.map((k) => [k, n[k]])), updatedAt: Date.now() }); };
function noteForm(r) {
  writing = r;
  $("#nbox").innerHTML = `<form><label>類型<select id="n-type">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label><label>標題<input id="n-title" maxlength="60" autocomplete="off"></label><label>內容<textarea id="n-body" rows="6" maxlength="1000"></textarea></label>
    <p class="btns">${r.on ? `<button value="keep">儲存</button>` : `<button value="on">發布</button><button value="keep">${r.at ? "只儲存" : "存成草稿"}</button>`}<button type="button" id="nback">取消</button></p><p id="nmsg" role="status"></p></form>`;
  $("#n-type").value = r.type || "bank"; $("#n-title").value = r.title || ""; $("#n-body").value = r.body || ""; $("#n-title").focus();
  $("#nback").onclick = () => noteList();
  $("#nbox form").onsubmit = async (e) => {
    e.preventDefault();
    const title = $("#n-title").value.trim(), on = r.on || e.submitter?.value !== "keep"; if (!title) { $("#nmsg").textContent = "尚未填寫標題"; return $("#n-title").focus(); }
    const bs = [...e.target.elements], patch = { type: $("#n-type").value, title, body: $("#n-body").value.trim(), on };
    bs.forEach((b) => { b.disabled = true; }); $("#nmsg").textContent = "儲存中";
    try { await saveNote(r, patch); await noteList(on && !r.on ? "已發布" : "已儲存"); } catch (x) { bs.forEach((b) => { b.disabled = false; }); $("#nmsg").textContent = failed(x); }
  };
}
$("#talk").onclick = () => { $("#ndlg").showModal(); noteList(); };
$("#ndlg").addEventListener("cancel", (e) => { if (writing) e.preventDefault(); });

$("#list").onclick = (e) => { const b = e.target.closest("[data-id]"); if (!b || busy) return; if (edit) { $("#msg").textContent = "修改尚未儲存"; return; } show(b.dataset.id); };
$("#fs").onchange = $("#fl").onchange = $("#fo").onchange = $("#fq").oninput = () => { list(); if (!edit && !shown().includes(cur)) show(shown()[0] ?? null); };

// ---------- 登入與載入 ----------
const shut = (on) => { $(".admin").classList.toggle("shut", on); ["#in", "#out", "#talk", "#bak", "#exit"].forEach((k) => { $(k).hidden = on; }); if (on) $("#count").textContent = ""; };
function gate(text, label, act) {
  shut(true); wait(text);
  if (!label) return;
  const b = document.createElement("button"); b.textContent = label; b.onclick = () => { b.disabled = true; Promise.resolve(act()).catch((e) => { b.disabled = false; $("#one .wait").textContent = /unauthorized-domain/.test(e?.code) ? "這個網址還沒加進 Firebase 的授權網域" : /operation-not-allowed|configuration-not-found/.test(e?.code) ? "Firebase 還沒啟用 Google 登入" : "登入沒有完成"; }); };
  $("#one").append(b);
}
async function load() {
  gate("載入中");
  try {
    const [docs, bank, st] = await Promise.all([db.reviews(), db.bank(), db.stats()]);
    if (bank?.length) QUESTIONS.splice(0, QUESTIONS.length, ...bank);
    stats = st; details = {}; cur = edit = null;
    const next = {};
    docs.forEach(({ id, ...v }) => { if (v.q?.id === id) next[id] = { ...v, status: ST[v.status] ? v.status : "pending" }; });
    merge(next); shut(false); counts(); list(); $("#in").disabled = false; show(shown()[0] ?? null);
  } catch (e) {
    /permission-denied/.test(e?.code) ? gate("這個帳號沒有後台權限", "換帳號登入", async () => { await db.logout(); await db.login(); }) : gate("載入失敗", "重新載入", load);
  }
}
$("#exit").onclick = () => { if (edit) { $("#msg").textContent = "修改尚未儲存"; return; } db.logout(); };
// 30 分鐘沒有操作就登出。寫到一半的內容先留在這個分頁，重新登入後接著寫
const IDLE = 30 * 60000, STAMP = "admin-active";
let kept = null;
const touch = () => { try { sessionStorage.setItem(STAMP, Date.now()); } catch {} };
const idle = () => { try { const t = +sessionStorage.getItem(STAMP); return !!t && Date.now() - t > IDLE; } catch { return false; } };
async function rest() {
  if (!user || importing || restoring || busy) return user && (importing || restoring || busy) ? touch() : undefined;
  if (!idle()) return;
  kept = { q: edit ? form() : null, note: writing ? { r: writing, type: $("#n-type").value, title: $("#n-title").value, body: $("#n-body").value } : null, memo: drafts };
  edit = null; writing = false; ["#dlg", "#idlg", "#ndlg", "#bdlg"].forEach((k) => { if ($(k).open) $(k).close(); });
  await db.logout();
}
// 登出後再登入，把剛才寫到一半的內容放回來
function resume() {
  const k = kept; kept = null; if (!k) return;
  drafts = { ...k.memo, ...drafts };
  if (k.q && rows[k.q.id]) { show(k.q.id); editor(k.q); }
  if (k.note) { $("#ndlg").showModal(); noteForm(k.note.r); $("#n-type").value = k.note.type; $("#n-title").value = k.note.title; $("#n-body").value = k.note.body; }
}
let last = 0;
["pointerdown", "keydown", "wheel", "touchstart"].forEach((k) => document.addEventListener(k, () => { if (user && !idle() && Date.now() - last > 5000) { last = Date.now(); touch(); } }, { passive: true, capture: true }));
document.addEventListener("visibilitychange", () => { if (!document.hidden) rest(); });
setInterval(rest, 20000);
window.onbeforeunload = (e) => { if (edit || importing || writing || restoring) e.preventDefault(); };
shut(true);
let user;
// 關掉很久的分頁被瀏覽器還原時，也當作閒置
const enter = (u) => { user = u; if (!db) return; if (u && idle()) return rest(); if (u) { touch(); return load().then(resume); } const late = idle(); try { sessionStorage.removeItem(STAMP); } catch {} gate(late ? "閒置太久，已登出" : "審題後台", "使用 Google 帳號登入", () => db.login()); };
// 放在別的網站的框裡時不啟動，避免有人蓋住畫面騙你按按鈕
if (window.top !== window.self) gate("審題後台不能在其他網頁裡開啟");
else connect(enter).then((c) => { if (!c) return gate("還沒設定 Firebase"); db = c; if (user !== undefined) enter(user); }, () => gate("載入失敗，請檢查網路後重新整理"));
