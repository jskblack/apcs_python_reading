{
const $ = (s) => document.querySelector(s), view = $("#view");
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pad = (n) => String(n).padStart(2, "0");
const L = "ABCDE", KEY = "reading-mock-v2", PAST = "reading-mock-past", DONE = "reading-mock-practice", SEEN = "reading-mock-news";
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

// 評價功能要連到 Firebase 才會出現
const cloud = typeof Cloud === "undefined" ? { on: false } : Cloud;
const byId = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));
const pool = (lv) => (lv === MOCK.id ? QUESTIONS : QUESTIONS.filter((q) => q.level === lv));
const PAPERS = [MOCK, ...LEVELS], level = (id) => PAPERS.find((l) => l.id === id);
const lvName = (id) => level(id)?.name || "自選";
const size = (lv) => { const n = Math.min(EXAM.count, pool(lv).length); return { n, minutes: Math.max(1, Math.round((n * EXAM.minutes) / EXAM.count)) }; };
const hm = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`; };
const left = () => Math.max(0, Math.ceil((S.end - Date.now()) / 1000));
const newNum = () => String(Math.floor(100000 + Math.random() * 900000));

// S：目前畫面與測驗、練習的狀態；done：每題最近一次的練習答案。都存在這台裝置的瀏覽器
const fresh = () => ({ step: "home", level: LEVELS[0].id, paper: MOCK.id, rule: "formal", name: "", num: "", qs: [], ans: {}, at: 0, start: 0, end: 0, drill: null, rec: null });
let S = fresh(), done = read(DONE, {}), noteText = "";
const keep = () => save(KEY, S);
const go = (step) => { S.step = step; keep(); draw(); view.focus({ preventScroll: true }); view.scrollTop = 0; };
function shuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// 題組：group 相同的題目（最多兩題）綁成一份，抽題和排序時不拆開
function units(qs) {
  const m = new Map();
  qs.forEach((q) => { const k = q.group || q.id; m.has(k) ? m.get(k).push(q) : m.set(k, [q]); });
  return [...m.values()];
}
const take = (list, n) => { let k = 0; return list.filter((u) => k + u.length <= n && (k += u.length)); };
// 抽題：模擬測驗先照 mix 從各難度抽，不夠再從剩下的題目補
function pickQuestions(paper) {
  const all = shuffle(units(pool(paper))), { n } = size(paper);
  const got = paper === MOCK.id ? LEVELS.flatMap((l) => take(all.filter((u) => u[0].level === l.id), MOCK.mix[l.id] || 0)) : [];
  got.push(...take(all.filter((u) => !got.includes(u)), n - got.flat().length));
  const left = all.filter((u) => !got.includes(u)).flat().slice(0, n - got.flat().length).map((q) => [q]);
  return shuffle([...got, ...left]).flat().map((q) => q.id);
}
// 題組的兩題都在這份題目裡時，標出題號
const groupNote = (ids, i) => {
  const g = byId[ids[i]].group, at = g ? ids.map((id, k) => k).filter((k) => byId[ids[k]].group === g) : [];
  return at.length > 1 ? `<p class="grp">第 ${at.map((k) => k + 1).join("、")} 題為題組</p>` : "";
};

// ---------- 共用：題目、解說、直譯器 ----------
const body = (q) => `<p>${esc(q.stem)}</p>${q.figure ? `<pre class="fig">${esc(q.figure)}</pre>` : ""}${q.code ? `<pre>${esc(q.code)}</pre>` : ""}`;
const plain = (q) => `${body(q)}<ol class="opts">${q.options.map((o, i) => `<li><b>(${L[i]})</b><span>${esc(o)}</span></li>`).join("")}</ol>`;
const marked = (q, a) => `<ol class="opts done">${q.options.map((o, i) => {
  const c = L[i], right = c === q.answer, mine = c === a;
  return `<li class="${right ? "right" : mine ? "wrong" : ""}"><b>(${c})</b><span>${esc(o)}</span>${right || mine ? `<em>${right && mine ? "你的答案，正確" : right ? "正確答案" : "你的答案"}</em>` : ""}</li>`;
}).join("")}</ol>`;
const explain = (q) => `${q.topic ? `<h3>考點</h3><p>${esc(q.topic)}</p>` : ""}
  <h3>解法</h3><p>${q.explanation ? esc(q.explanation) : "尚無解說"}</p>
  ${q.note ? `<h3>注意</h3><p>${esc(q.note)}</p>` : ""}`;
const score = (avg, id) => (avg[id] ? `評價 ${avg[id]}` : "");
const mountRunner = (el, q) => Runner.mount(el, { code: q.run || q.code, stdin: q.input || "" });
const levelCards = (name, list, now, extra) => list.map((l) => `<label><input type="radio" name="${name}" value="${l.id}" ${l.id === now ? "checked" : ""}><b>${esc(l.name)}</b><small>${extra(l)}</small></label>`).join("");

// ---------- 練習的驗證碼 ----------
// 每看幾題要輸入一次，題數在 settings.js 的 GATE。這是擋自動點網頁的程式用的，題庫檔案本身仍然是公開的
const EVERY = typeof GATE === "number" ? GATE : 20;
const gate = {
  left: +(() => { try { return sessionStorage.getItem("reading-mock-gate"); } catch { return 0; } })() || 0, open: new Set(),
  set(n) { this.left = n; try { sessionStorage.setItem("reading-mock-gate", n); } catch {} },
  // 回傳 true 表示可以看這一題
  pass(id) { if (!EVERY || this.open.has(id)) return true; if (this.left < 1) return false; this.open.add(id); this.set(this.left - 1); return true; },
};
const rnd = (a, b) => a + Math.random() * (b - a);
function paint(cv) {
  const abc = "ACDEFGHJKLMNPQRTUVWXY34679", c = cv.getContext("2d"), W = cv.width, H = cv.height, ink = () => `hsl(${rnd(0, 360)} 60% ${rnd(22, 40)}%)`;
  const code = [...crypto.getRandomValues(new Uint32Array(5))].map((x) => abc[x % abc.length]).join("");
  c.fillStyle = "#f3f4f5"; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { c.fillStyle = `hsl(${rnd(0, 360)} 40% ${rnd(55, 80)}%)`; c.fillRect(rnd(0, W), rnd(0, H), rnd(2, 5), rnd(2, 5)); }
  c.textAlign = "center"; c.textBaseline = "middle";
  [...code].forEach((ch, i) => { c.save(); c.translate(W * (0.13 + i * 0.185) + rnd(-6, 6), H / 2 + rnd(-14, 14)); c.rotate(rnd(-0.4, 0.4)); c.transform(1, rnd(-0.15, 0.15), rnd(-0.25, 0.25), 1, 0, 0); c.font = `700 ${rnd(72, 92)}px ${["Georgia, serif", "Verdana, sans-serif", "Consolas, monospace"][Math.floor(rnd(0, 3))]}`; c.fillStyle = ink(); c.fillText(ch, 0, 0); c.restore(); });
  for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(0, rnd(0, H)); c.bezierCurveTo(W * 0.3, rnd(0, H), W * 0.7, rnd(0, H), W, rnd(0, H)); c.strokeStyle = ink(); c.lineWidth = rnd(2, 4); c.stroke(); }
  return code;
}
function askCode(box, next) {
  box.innerHTML = `<form class="gate"><h2>驗證碼</h2><div class="pic"><canvas width="480" height="160" role="img" aria-label="驗證碼圖片"></canvas><button type="button" class="swap">換一張</button></div>
    <label>圖中的 5 個英文字母或數字<input maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false"></label><p class="err" role="alert"></p><p class="btns"><button>確定</button></p></form>`;
  const f = box.firstChild, inp = f.querySelector("input"), cv = f.querySelector("canvas"), err = f.querySelector(".err");
  let code = paint(cv);
  const swap = () => { code = paint(cv); inp.value = ""; inp.focus(); };
  f.querySelector(".swap").onclick = () => { err.textContent = ""; swap(); };
  f.onsubmit = (e) => {
    e.preventDefault();
    const v = inp.value.normalize("NFKC").replace(/\s/g, "").toUpperCase();
    if (!v) return inp.focus();
    if (v !== code) { err.textContent = "驗證碼錯誤"; return swap(); }
    gate.set(EVERY); next();
  };
  inp.focus({ preventScroll: true });
}

const screens = {
  home() {
    view.innerHTML = `<div class="page"><div class="areas">
      <button data-go="practice"><b>練習</b><span>${QUESTIONS.length} 題，三種難度</span></button>
      <button data-go="test"><b>測驗</b><span>${EXAM.count} 題，${EXAM.minutes} 分鐘</span></button></div>
      <p class="more"><button data-go="review">複習作答紀錄</button></p>
      ${S.drill ? `<p class="note">${esc(S.drill.title)}，第 ${S.drill.at + 1} 題<button class="link" id="resume">繼續練習</button></p>` : ""}
      <p class="note">非 APCS 官方網站。部分題目與解說取自吳邦一教授〈APCS Python 程式識讀 125 題〉。</p>${cloud.guarded ? `<p class="note">本站使用 reCAPTCHA，適用 Google 的<a href="https://policies.google.com/privacy" target="_blank" rel="noopener">隱私權政策</a>和<a href="https://policies.google.com/terms" target="_blank" rel="noopener">服務條款</a>。</p>` : ""}</div>`;
    if (S.drill) $("#resume").onclick = () => go("drill");
  },

  // ---------- 練習 ----------
  practice() {
    view.innerHTML = `<div class="page"><h1>選擇練習題本</h1><form id="f"><fieldset class="books"><legend hidden>難度</legend>${levelCards("lv", LEVELS, S.level, (l) => {
      const p = pool(l.id), d = p.filter((q) => done[q.id]);
      return `${p.length} 題，做過 ${d.length}，答對 ${d.filter((q) => done[q.id] === q.answer).length}`;
    })}</fieldset><p class="go btns"><button>開始練習</button><button type="button" id="wrong">重練答錯題目</button><button type="button" id="again">全部重做</button></p><p class="err" role="alert"></p></form></div>`;
    const f = $("#f"), pick = () => units(pool(S.level)).flat();
    const drill = (qs, title, ans) => { const at = qs.findIndex((q) => !ans[q.id]); S.drill = { title, qs: qs.map((q) => q.id), ans, at: Math.max(0, at) }; go("drill"); };
    f.onchange = () => { S.level = f.elements.lv.value; $(".err").textContent = ""; keep(); };
    f.onsubmit = (e) => { e.preventDefault(); const qs = pick(); if (qs.length) drill(qs, `練習：${lvName(S.level)}`, Object.fromEntries(qs.filter((q) => done[q.id]).map((q) => [q.id, done[q.id]]))); };
    $("#wrong").onclick = () => {
      const qs = pick().filter((q) => done[q.id] && done[q.id] !== q.answer);
      qs.length ? drill(qs, `練習：${lvName(S.level)}（答錯題目）`, {}) : ($(".err").textContent = "沒有答錯的題目");
    };
    $("#again").onclick = () => { const qs = pick(); if (qs.length) drill(qs, `練習：${lvName(S.level)}`, {}); };
  },

  drill() {
    const D = S.drill;
    if (!D) return go("practice");
    const n = D.qs.length;
    let avg = {};
    if (D.review && cloud.on) cloud.averages(D.qs).then((a) => { avg = a; const el = $("#tell .avg"); if (el && S.drill === D) el.textContent = score(avg, D.qs[D.at]); }).catch(() => {});
    view.innerHTML = `<div class="drill"><div class="dhead"><h1></h1><select id="jump" aria-label="快速跳題"></select>
      <div class="btns"><button id="prev">上一題</button><button id="next">下一題</button><button id="all">題目總覽</button></div></div>
      <div class="two"><section class="q" id="ask"></section><section id="tell" aria-live="polite"></section></div></div>`;
    const show = (top = true) => {
      const id = D.qs[D.at], q = byId[id], a = D.ans[id];
      $("h1").textContent = `${D.title}，第 ${D.at + 1} / ${n} 題`;
      $("#jump").innerHTML = D.qs.map((x, i) => `<option value="${i}">第${i + 1}題${D.ans[x] ? (D.ans[x] === byId[x].answer ? "　答對" : D.ans[x] === "-" ? "　看過" : "　答錯") : ""}</option>`).join("");
      $(".two").classList.toggle("solo", !a);
      $("#jump").value = D.at; $("#prev").disabled = D.at === 0; $("#next").textContent = D.at === n - 1 ? "完成練習" : "下一題";
      if (!D.review && !gate.pass(id)) { $(".two").classList.add("solo"); $("#tell").innerHTML = ""; askCode($("#ask"), show); if (top) view.scrollTop = 0; return keep(); }
      if (a) {
        $("#ask").innerHTML = groupNote(D.qs, D.at) + body(q) + marked(q, a) + `<p class="btns"><button id="redo">重做這題</button></p>`;
        $("#tell").innerHTML = `<h2 class="${a === q.answer ? "ok" : "no"}">${a === q.answer ? "答對了" : a === "-" ? `正確答案是 (${q.answer})` : `答錯了，正確答案是 (${q.answer})`}<span class="avg">${score(avg, id)}</span></h2><div class="why">${explain(q)}</div><h2>Python 直譯器</h2><div id="run"></div>`;
        mountRunner($("#run"), q);
        $("#redo").onclick = () => { delete D.ans[id]; keep(); show(); };
      } else {
        $("#ask").innerHTML = `${groupNote(D.qs, D.at)}${body(q)}<form id="ansform"><fieldset class="pickopts"><legend hidden>選項</legend>${q.options.map((o, i) => `<label><input type="radio" name="o" value="${L[i]}"><b>(${L[i]})</b><span>${esc(o)}</span></label>`).join("")}</fieldset>
          <p class="btns"><button id="check" disabled>對答案</button><button type="button" id="peek">看解說</button></p></form>`;
        $("#tell").innerHTML = "";
        const f = $("#ansform");
        const answer = (v) => { D.ans[id] = v; if (v !== "-") { done[id] = v; save(DONE, done); } keep(); show(false); if (matchMedia("(max-width:900px)").matches) $("#tell").scrollIntoView({ block: "start" }); };
        f.onchange = () => { $("#check").disabled = false; };
        f.onsubmit = (e) => { e.preventDefault(); if (f.elements.o.value) answer(f.elements.o.value); };
        $("#peek").onclick = () => answer("-");
      }
      if (top) view.scrollTop = 0;
      keep();
    };
    $("#jump").onchange = (e) => { D.at = +e.target.value; show(); };
    $("#prev").onclick = () => { D.at = Math.max(0, D.at - 1); show(); };
    $("#next").onclick = () => { if (D.at === n - 1) return go("overview"); D.at++; show(); };
    $("#all").onclick = () => go("overview");
    show();
  },

  overview() {
    const D = S.drill;
    if (!D) return go("practice");
    const st = (id) => (!D.ans[id] ? "" : D.ans[id] === "-" ? "seen" : D.ans[id] === byId[id].answer ? "good" : "bad"), count = (k) => D.qs.filter((id) => st(id) === k).length;
    view.innerHTML = `<div class="page"><h1>${esc(D.title)}</h1><p class="say">答對 ${count("good")} 題，答錯 ${count("bad")} 題，看過 ${count("seen")} 題，未做 ${count("")} 題</p>
      <div class="tiles">${D.qs.map((id, i) => `<button class="${st(id)}" data-i="${i}">${i + 1}<small>${{ good: "對", bad: "錯", seen: "看過" }[st(id)] || "未做"}</small></button>`).join("")}</div>
      <p class="btns go"><button id="rewrong" ${count("bad") + count("seen") ? "" : "disabled"}>重練答錯和看過的題目</button><button data-go="practice">其他題本</button></p></div>`;
    view.querySelectorAll("[data-i]").forEach((b) => { b.onclick = () => { D.at = +b.dataset.i; go("drill"); }; });
    $("#rewrong").onclick = () => { S.drill = { title: D.title.replace(/（重練）$/, "") + "（重練）", qs: D.qs.filter((id) => ["bad", "seen"].includes(st(id))), ans: {}, at: 0, review: D.review }; go("drill"); };
  },

  // ---------- 測驗 ----------
  test() {
    view.innerHTML = `<div class="page"><h1>選擇測驗題本</h1><form id="f"><fieldset class="books"><legend hidden>題本</legend>${levelCards("lv", PAPERS, S.paper, (l) => { const z = size(l.id); return `題庫 ${pool(l.id).length} 題，抽 ${z.n} 題，${z.minutes} 分鐘`; })}</fieldset>
      <fieldset class="books rule"><legend>交卷時間</legend>
        <label><input type="radio" name="rule" value="formal" ${S.rule === "formal" ? "checked" : ""}><span>依正式規則</span></label>
        <label><input type="radio" name="rule" value="free" ${S.rule === "free" ? "checked" : ""}><span>不限</span></label></fieldset>
      <p class="go"><button>進入測驗</button></p></form></div>`;
    const f = $("#f");
    f.onchange = () => { S.paper = f.elements.lv.value; S.rule = f.elements.rule.value; keep(); };
    f.onsubmit = (e) => { e.preventDefault(); if (!pool(S.paper).length) return; S.num = newNum(); go("login"); };
  },

  login() {
    view.innerHTML = `<form class="login"><dl>
      <dt>檢測科目:</dt><dd>程式識讀</dd><dt>題本:</dt><dd>${esc(lvName(S.paper))}</dd>
      <dt>開始時間:</dt><dd>${hm(Date.now())}</dd><dt>檢測時長:</dt><dd>${size(S.paper).minutes} 分鐘</dd></dl>
      <dl class="second"><dt><label for="name">應測者姓名:</label></dt><dd><input id="name" autocomplete="off" maxlength="20" value="${esc(S.name)}"></dd>
      <dt>應測編號:</dt><dd>${esc(S.num)}</dd>
      <dt><label for="code">再輸入一次編號:</label></dt><dd><input id="code" type="password" inputmode="numeric" autocomplete="off" maxlength="6"></dd></dl>
      <p class="err" role="alert"></p><p class="center"><button>資料確認無誤</button></p></form>`;
    const f = $(".login"), err = $(".err");
    $("#name").oninput = (e) => { S.name = e.target.value; keep(); };
    f.onsubmit = (e) => {
      e.preventDefault();
      if (!S.name.trim()) { err.textContent = "尚未輸入姓名"; $("#name").focus(); return; }
      if ($("#code").value.trim() !== S.num) { err.textContent = "兩次編號不同"; $("#code").select(); return; }
      go("rules");
    };
    $(S.name ? "#code" : "#name").focus();
  },

  rules() {
    const z = size(S.paper);
    view.innerHTML = `<div class="page rules"><h1>程式識讀</h1><h2>題數：${z.n} 題</h2><p class="red">檢測注意事項</p>
      <ol><li>檢測時間 ${z.minutes} 分鐘，時間到自動交卷。</li>
      <li>全部為單選題，交卷前都可以修改答案。</li>
      <li>可使用計算紙，不可執行程式或查詢資料。</li>
      <li>${S.rule === "formal" ? `開始滿 ${EARLY.after} 分鐘後，至結束前 ${EARLY.before} 分鐘，可提早交卷。` : "可隨時交卷。"}</li></ol><p><button id="start">開始檢測並開始計時</button></p></div>`;
    $("#start").onclick = () => {
      S.qs = pickQuestions(S.paper);
      S.ans = {}; S.at = 0; S.start = Date.now(); S.end = S.start + z.minutes * 60000;
      go("exam");
    };
  },

  exam() {
    const n = S.qs.length, letters = [...L].slice(0, Math.max(...S.qs.map((i) => byId[i].options.length)));
    view.innerHTML = `<div class="exam"><div class="head"><h1 id="no" aria-live="polite"></h1><div><span id="left"></span><br>題本: ${esc(lvName(S.paper))}</div></div>
      <div class="paper q" id="paper" tabindex="0"></div>
      <div class="ctrl"><select id="jump" aria-label="快速跳題">${S.qs.map((_, i) => `<option value="${i}">第${i + 1}題</option>`).join("")}</select>
      <div class="pick"><button id="prev">前一題</button>${letters.map((c) => `<label><input type="radio" name="ans" value="${c}">${c}</label>`).join("")}<button id="next">下一題</button></div>
      <div class="end"><button id="finish">結束作答，送出答案</button><small id="when"></small></div></div></div>`;
    const show = () => {
      const q = byId[S.qs[S.at]];
      $("#no").textContent = `第${S.at + 1}題`;
      $("#paper").innerHTML = groupNote(S.qs, S.at) + plain(q); $("#paper").scrollTop = 0;
      $("#jump").value = S.at; $("#prev").disabled = S.at === 0; $("#next").disabled = S.at === n - 1;
      document.querySelectorAll("[name=ans]").forEach((r, i) => { r.checked = S.ans[S.at] === r.value; r.parentNode.hidden = i >= q.options.length; });
      keep();
    };
    const move = (i) => { S.at = Math.min(n - 1, Math.max(0, i)); show(); };
    $("#jump").onchange = (e) => move(+e.target.value);
    $("#prev").onclick = () => move(S.at - 1);
    $("#next").onclick = () => move(S.at + 1);
    $(".pick").onchange = (e) => { S.ans[S.at] = e.target.value; keep(); };
    $("#finish").onclick = () => go("confirm");
    show();
  },

  confirm() {
    view.innerHTML = `<div class="grey"><div class="sum"><div class="marks">${S.qs.map((_, i) => `<span>Q${i + 1}:<b>${S.ans[i] ? "V" : ""}</b></span>`).join("")}</div>
      <p class="say">尚有${S.qs.length - Object.keys(S.ans).length}題未作答<br><span id="left"></span><br>送出後不能再作答。</p>
      <p class="btns mid"><button id="again">返回題目列表繼續作答</button><button id="sure">確定結束作答</button></p></div></div>`;
    $("#again").onclick = () => go("exam");
    $("#sure").onclick = finish;
    $("#again").focus();
  },

  over() {
    view.innerHTML = `<div class="grey"><div class="over">檢測結束<br><button id="see">查看成績</button></div></div>`;
    $("#see").onclick = () => go("result");
  },

  // ---------- 成績與還原後的作答紀錄 ----------
  result() {
    const R = S.rec;
    if (!R) return go("home");
    const r = grade(R), used = Math.max(0, Math.round((R.done - R.start) / 1000)), miss = r.n - Object.keys(R.ans).length;
    const redo = R.qs.filter((id, i) => R.ans[i] !== byId[id].answer);
    view.innerHTML = `<div class="page"><h1>成績</h1>${noteText ? `<p class="say">${esc(noteText)}</p>` : ""}<div class="score"><div class="big">${r.score}<small> 分</small></div>
      <p>${esc([R.name, `題本 ${lvName(R.level)}`, R.done ? `${ymd(R.done)} ${hm(R.done)} 交卷` : ""].filter(Boolean).join("，"))}<br>答對 ${r.ok} 題，答錯 ${r.n - r.ok - miss} 題，未作答 ${miss} 題${R.start && R.done ? `<br>作答時間 ${Math.floor(used / 60)} 分 ${used % 60} 秒` : ""}${r.n >= EXAM.count ? `，參考級分 ${GRADES.find((g) => r.score >= g[0])[1]} 級` : ""}${R.level === MOCK.id ? `<br>${LEVELS.map((l) => { const at = R.qs.map((id, i) => i).filter((i) => byId[R.qs[i]].level === l.id); return `${esc(l.name)} ${at.filter((i) => R.ans[i] === byId[R.qs[i]].answer).length} / ${at.length}`; }).join("，")}` : ""}</p></div>
      <p class="btns"><button id="save">下載作答紀錄</button><button id="redo" ${redo.length ? "" : "disabled"}>重練答錯和未作答</button><button id="redoall">全部重練</button></p>
      <p class="tip2" id="saved" role="status"></p><div id="rawbox"></div>
      <div class="tools"><h2>逐題檢討</h2><button id="only" aria-pressed="false">只看答錯和未作答</button></div>
      <div id="list">${R.qs.map((id, i) => {
        const q = byId[id], a = R.ans[i], ok = a === q.answer;
        return `<details class="${ok ? "good" : ""}" data-i="${i}"><summary><span>第${i + 1}題</span><span class="${ok ? "ok" : "no"}">${ok ? "答對" : a ? "答錯" : "未作答"}</span><span>${esc(q.topic || q.stem.split("\n")[0])}</span><span class="avg">${R.rated?.[i] ? `已評 ${esc(R.rated[i])}` : ""}</span></summary><div class="body"></div></details>`;
      }).join("")}</div></div>`;
    noteText = "";
    view.querySelectorAll("details").forEach((d) => {
      d.ontoggle = () => {
        const box = d.querySelector(".body"), i = +d.dataset.i, q = byId[R.qs[i]];
        if (!d.open || box.innerHTML) return;
        box.innerHTML = `<div class="q">${groupNote(R.qs, i)}${body(q)}${marked(q, R.ans[i])}</div><div class="why">${explain(q)}</div>${R.open && R.ans[i] && cloud.on ? `<form class="rate"></form>` : ""}<p class="btns"><button class="torun">Python 直譯器</button></p><div class="slot"></div>`;
        if (box.querySelector(".rate")) rating(d, R, i);
        box.querySelector(".torun").onclick = (e) => { e.target.parentNode.remove(); mountRunner(box.querySelector(".slot"), q); };
      };
    });
    // 剛考完可以評價；從複習打開的紀錄只顯示平均分
    if (!R.open && cloud.on) cloud.averages(R.qs).then((a) => view.querySelectorAll("details").forEach((d) => { if (S.rec === R) d.querySelector(".avg").textContent = score(a, R.qs[+d.dataset.i]); })).catch(() => {});
    $("#only").onclick = (e) => {
      const on = e.target.getAttribute("aria-pressed") !== "true";
      e.target.setAttribute("aria-pressed", on); e.target.textContent = on ? "看全部題目" : "只看答錯和未作答";
      view.querySelectorAll("details.good").forEach((d) => { d.hidden = on; });
    };
    const again = (qs, t) => { S.drill = { title: `複習：${lvName(R.level)}${t}`, qs, ans: {}, at: 0, review: true }; go("drill"); };
    $("#redo").onclick = () => again(redo, "（答錯和未作答）");
    $("#redoall").onclick = () => again([...R.qs], "");
    $("#save").onclick = () => download(R, r);
  },

  review() {
    const past = read(PAST, []);
    view.innerHTML = `<div class="page"><h1>複習</h1>
      <p class="btns go"><label class="file">載入作答紀錄檔<input id="file" type="file" accept=".csv,text/csv"></label></p><p class="err" role="alert"></p>
      <section class="past"><h2>測驗紀錄</h2>${past.length ? `<table><thead><tr><th>交卷時間</th><th>題本</th><th>答對</th><th>分數</th><th></th></tr></thead><tbody>${past.slice(0, 30).map((p, i) => `
        <tr><td>${esc(`${ymd(p.t)} ${hm(p.t)}`)}</td><td>${esc(p.book)}</td><td>${esc(p.ok)} / ${esc(p.n)}</td><td>${esc(p.score)}</td><td>${p.rec ? `<button data-p="${i}">打開</button>` : ""}</td></tr>`).join("")}</tbody></table>` : "<p>沒有測驗紀錄</p>"}<div id="wipe"><p class="btns go"><button>清除紀錄</button></p></div></section></div>`;
    wiper($("#wipe"));
    $("#file").onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const { rec, missing } = Record.fromCSV(Record.decode(await file.arrayBuffer()), byId, PAPERS);
        S.rec = rec; noteText = `${file.name}${missing ? `，${missing} 題已下架` : ""}`; go("result");
      } catch (x) { $(".err").textContent = `無法載入：${x.message}`; e.target.value = ""; }
    };
    view.querySelectorAll("[data-p]").forEach((b) => { b.onclick = () => {
      const rec = past[+b.dataset.p].rec, keepAt = rec.qs.map((id, i) => i).filter((i) => byId[rec.qs[i]]);
      if (!keepAt.length) { $(".err").textContent = "這次測驗的題目都已下架"; return; }
      S.rec = { ...rec, qs: keepAt.map((i) => rec.qs[i]), ans: Object.fromEntries(keepAt.map((i, k) => [k, rec.ans[i]]).filter((x) => x[1])) }; go("result");
    }; });
  },
};

// 清除這台裝置上的測驗紀錄、練習進度和姓名，給公用電腦用
function wiper(box) {
  const first = box.innerHTML;
  box.querySelector("button").onclick = () => {
    box.innerHTML = `<p class="go">這台裝置上的測驗紀錄、練習進度和姓名都會清除，無法復原。</p><p class="btns go"><button class="sure">確定清除</button><button class="back">取消</button></p>`;
    box.querySelector(".back").onclick = () => { box.innerHTML = first; wiper(box); };
    box.querySelector(".sure").onclick = () => { [PAST, DONE, KEY].forEach((k) => { try { localStorage.removeItem(k); } catch {} }); S = fresh(); done = {}; go("review"); $("#wipe").innerHTML = `<p class="go" role="status">已清除</p>`; };
    box.querySelector(".back").focus();
  };
}

// 測驗後的題目評價：1 到 5 分，低於 2 分必須填原因。送出後不能修改
function rating(d, R, i) {
  const f = d.querySelector(".rate"), tag = d.querySelector(".avg");
  if (R.rated?.[i]) { f.innerHTML = `<p role="status">已送出評價</p>`; return; }
  f.innerHTML = `<fieldset><legend>題目評價</legend><span>很差</span>${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="s" value="${n}">${n}</label>`).join("")}<span>很好</span></fieldset>
    <label class="bad" hidden>原因（必填）<textarea rows="2" maxlength="300" required></textarea></label>
    <p class="btns"><button disabled>送出評價</button><span role="status"></span></p>`;
  const why = f.querySelector("textarea"), btn = f.querySelector("button"), say = f.querySelector("[role=status]");
  const low = () => +f.elements.s.value < 2;
  f.onchange = f.oninput = () => { const n = f.elements.s.value; f.querySelector(".bad").hidden = !n || !low(); why.required = !!n && low(); btn.disabled = !n || (low() && !why.value.trim()); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const n = +f.elements.s.value; if (!n || btn.disabled || (low() && !why.value.trim())) return;
    const parts = [...f.elements]; parts.forEach((x) => { x.disabled = true; }); say.textContent = "送出中";
    try {
      await cloud.rate(R.qs[i], n, why.value.trim());
      (R.rated ||= {})[i] = n; if (S.rec === R) keep();
      tag.textContent = `已評 ${n}`; f.innerHTML = `<p role="status">已送出評價</p>`;
    } catch { parts.forEach((x) => { x.disabled = false; }); say.textContent = "送出失敗，請重試"; }
  };
}

// ---------- 更新通知 ----------
const KINDS = { bank: "題庫更新", new: "新功能", main: "重要消息" };
function news() {
  if (!cloud.on || !cloud.notices || !$("#news")) return;
  const btn = $("#news"), box = $("#newsbox"), list = $("#newslist"), dot = btn.querySelector("i"), one = (t) => { list.innerHTML = `<p>${t}</p>`; };
  let rows = null;
  const load = () => cloud.notices().then((r) => {
    rows = r; dot.hidden = !r.some((x) => x.at > read(SEEN, 0)); btn.setAttribute("aria-label", dot.hidden ? "更新通知" : "更新通知，有新通知");
    list.innerHTML = r.map((x) => `<article class="news"><span class="kind ${KINDS[x.type] ? x.type : "main"}">${KINDS[x.type] || KINDS.main}</span><time>${ymd(x.at)}</time><h3>${esc(x.title)}</h3>${x.body ? `<p>${esc(x.body)}</p>` : ""}</article>`).join("") || "<p>目前沒有通知</p>";
  });
  const seen = () => { if (rows?.length) save(SEEN, rows[0].at); dot.hidden = true; btn.setAttribute("aria-label", "更新通知"); };
  btn.hidden = false;
  load().catch(() => {});
  btn.onclick = () => { box.showModal(); if (rows) return seen(); one("載入中"); load().then(seen, () => one("載入失敗，請稍後再試")); };
  $("#newsx").onclick = () => box.close();
  box.onclick = (e) => { if (e.target === box) box.close(); };
}

function grade(R) {
  const n = R.qs.length, ok = R.qs.filter((id, i) => R.ans[i] === byId[id].answer).length;
  return { n, ok, score: Math.floor((ok * 100) / n) };
}

function finish() {
  S.rec = { name: S.name.trim(), num: S.num, level: S.paper, start: S.start, done: Math.min(Date.now(), S.end), qs: S.qs, ans: S.ans };
  save(PAST, [{ t: S.rec.done, book: lvName(S.paper), ...grade(S.rec), rec: S.rec }, ...read(PAST, [])].slice(0, 30));
  S.rec = { ...S.rec, open: true };
  go("over");
}

// 在 Claude 頁面裡要透過它的下載功能；放在一般網站時直接下載
const claudeSave = window.claude?.use ? window.claude.use("downloads").catch(() => null) : null;
async function download(R, sum) {
  const data = Record.toCSV(R, byId, lvName, sum), d = new Date(R.done || Date.now());
  const filename = `程式識讀_${lvName(R.level)}_${(R.name || "練習").replace(/[\\/:*?"<>|\s]/g, "_")}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.csv`;
  const say = (t) => { const el = $("#saved"); if (el) el.textContent = t; };
  try {
    if (claudeSave) {
      const dl = await Promise.race([claudeSave, new Promise((r) => setTimeout(r, 5000, null))]);
      if (!dl) throw 0;
      await dl.save({ filename, data });
    } else {
      const a = document.createElement("a"), url = URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8" }));
      a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    say("已下載");
  } catch {
    say("無法下載，可複製以下內容存成 .csv 檔");
    const box = $("#rawbox"); if (!box) return;
    box.innerHTML = `<textarea readonly rows="6" class="raw" aria-label="作答紀錄內容"></textarea>`;
    box.firstChild.value = data.slice(1); box.firstChild.select();
  }
}

function tick() {
  const now = new Date(), live = S.step === "exam" || S.step === "confirm";
  $("#clock").textContent = `現在時間:${ymd(now)} ${hm(now)}:${pad(now.getSeconds())}`;
  if (!live) return;
  const s = left();
  if (s <= 0) return finish();
  const el = $("#left");
  el.textContent = S.step === "exam" ? `距離檢測時間結束尚有${Math.floor(s / 60)}分${pad(s % 60)}秒` : `距離結束時間尚有${Math.floor(s / 3600)}小時${Math.floor(s / 60) % 60}分${s % 60}秒`;
  el.className = s <= 300 ? "late" : "";
  const from = S.start + EARLY.after * 60000, to = S.end - EARLY.before * 60000, strict = S.rule === "formal", open = !strict || (now >= from && now <= to);
  if (S.step === "exam") {
    $("#finish").disabled = !open;
    $("#when").textContent = strict ? (now > to ? "時間到自動交卷" : `${hm(from)} 至 ${hm(to)} 可提早交卷`) : "";
  } else $("#sure").disabled = !open;
}

const AREA = { practice: "practice", drill: "practice", overview: "practice", test: "test", login: "test", rules: "test", result: "review", review: "review", home: "home" };
function draw() {
  const locked = ["exam", "confirm", "over"].includes(S.step);
  $("#top").hidden = S.step === "exam"; $("#nav").hidden = locked;
  document.querySelectorAll("#nav [data-go]").forEach((b) => (AREA[S.step] === b.dataset.go ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  $("#who b").textContent = locked || S.step === "rules" || S.step === "login" ? `應測編號:${S.num}` : "";
  $("#who").hidden = !$("#who b").textContent;
  screens[S.step]();
  tick();
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) go(b.dataset.go); });

function start(d) {
  // 題庫讀不到時不動學生的紀錄，等連線恢復再開
  if (!QUESTIONS.length) { $("#nav").hidden = true; $("#who").hidden = true; view.innerHTML = `<div class="wait center"><p>題庫載入失敗</p><p class="go"><button>重新載入</button></p></div>`; view.querySelector("button").onclick = () => location.reload(); return; }
  const old = d?.step ? d : read(KEY, null);
  if (old && screens[old.step] && LEVELS.some((l) => l.id === old.level)) {
    S = { ...fresh(), ...old };
    if (!level(old.paper)) S.paper = ["login", "rules", "exam", "confirm", "over"].includes(S.step) ? S.level : MOCK.id; // 舊版的測驗和練習共用 level
    if (S.drill) { const at = S.drill.qs[S.drill.at]; S.drill.qs = S.drill.qs.filter((i) => byId[i]); S.drill.at = Math.max(0, S.drill.qs.indexOf(at)); if (!S.drill.qs.length) S.drill = null; }
    if (S.qs.some((i) => !byId[i]) || (S.rec && S.rec.qs.some((i) => !byId[i]))) S = { ...fresh(), name: S.name, drill: S.drill };
  }
  draw(); news();
  setInterval(tick, 500);
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => S);
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
