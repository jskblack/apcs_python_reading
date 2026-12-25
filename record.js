// 作答紀錄檔（CSV）：可以用 Excel 打開，也可以載入複習區還原
const Record = (() => {
const TITLE = "程式識讀模擬測驗作答紀錄";
const pad = (n) => String(n).padStart(2, "0");
const stamp = (t) => { const d = new Date(t); return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
// 開頭是 = + - @ 的文字，Excel 會當成公式，前面補一個單引號
const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const clean = (s) => s.replace(/^'(?=[=+\-@\t])/, "").trim();

function toCSV(rec, byId, nameOf, sum) {
  const rows = [[TITLE, "1"], ["姓名", rec.name], ["應測編號", rec.num], ["題本", nameOf(rec.level)], ["開始時間", stamp(rec.start)], ["交卷時間", stamp(rec.done)],
    ["答對題數", sum.ok], ["總題數", sum.n], ["分數", sum.score], [], ["題號", "題目代號", "你的答案", "正確答案", "結果", "考點", "題目", "難度"]];
  rec.qs.forEach((id, i) => {
    const q = byId[id], a = rec.ans[i] || "";
    rows.push([i + 1, id, a, q?.answer, !a ? "未作答" : a === q?.answer ? "答對" : "答錯", q?.topic, q?.stem.split("\n")[0], nameOf(q?.level)]);
  });
  return "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

function parse(text) {
  text = text.replace(/^\ufeff/, "");
  const first = text.slice(0, text.search(/[\r\n]|$/)), sep = [",", "\t", ";"].find((c) => first.includes(c)) || ",";
  const rows = [[]]; let s = "", q = false;
  const end = () => { rows.at(-1).push(clean(s)); s = ""; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { s += '"'; i++; } else q = false; } else s += c; }
    else if (c === '"') q = true;
    else if (c === sep) end();
    else if (c === "\n") { end(); rows.push([]); }
    else if (c !== "\r") s += c;
  }
  end();
  return rows;
}

function fromCSV(text, byId, levels) {
  const rows = parse(text);
  if (rows[0]?.[0] !== TITLE) throw new Error("不是作答紀錄檔");
  const at = rows.findIndex((r) => r[0] === "題號" && r[1] === "題目代號");
  if (at < 0) throw new Error("找不到作答內容");
  const head = Object.fromEntries(rows.slice(1, at).map((r) => [r[0], r[1] || ""]));
  const list = rows.slice(at + 1).filter((r) => r[1]), known = list.filter((r) => byId[r[1]]);
  if (!known.length) throw new Error("題目都已下架");
  const time = (s) => { const t = Date.parse((s || "").replace(/-/g, "/")); return Number.isFinite(t) ? t : 0; };
  const rec = { name: head["姓名"] || "", num: head["應測編號"] || "", level: levels.find((l) => l.name === (head["題本"] || head["難度"]))?.id || "", start: time(head["開始時間"]), done: time(head["交卷時間"]), qs: known.map((r) => r[1]), ans: {} };
  known.forEach((r, i) => { const a = (r[2] || "").toUpperCase(); if (/^[A-E]$/.test(a)) rec.ans[i] = a; });
  return { rec, missing: list.length - known.length };
}

// Excel 另存的 CSV 可能是 Big5 編碼
function decode(buf) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("big5").decode(buf); }
}
return { toCSV, fromCSV, decode, stamp };
})();
