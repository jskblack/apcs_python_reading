// 程式直譯器：在瀏覽器裡執行 Python（Pyodide）。第一次執行才下載，需要網路。
// Python 在 runner-frame.html 裡執行，和網站隔離，這裡只負責畫面和傳遞程式碼、結果。
// Runner.mount(元素, { code, stdin }) 會在該元素裡放一組編輯器、執行、逐步執行
const Runner = (() => {
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// 執行學生程式的 Python 外殼：限制步數與輸出量，避免無窮迴圈卡住網頁；逐步執行時記下每一行的變數
const HARNESS = `
import sys, io, json, types
def _mock_run(src, stdin, want):
    LIMIT, KEEP, OUTMAX, NAME = 300000, 1500, 20000, '<程式>'
    class Stop(BaseException): pass
    class Out(io.StringIO):
        def write(self, s):
            if self.tell() > OUTMAX: raise Stop('輸出超過 2 萬字，已停止')
            return super().write(s)
    out, steps, state = Out(), [], {'n': 0, 'cut': False}
    lines = iter(stdin.split('\\n') if stdin else [])
    def fake_input(prompt=''):
        out.write(str(prompt))
        try: return next(lines)
        except StopIteration: raise EOFError('輸入資料不足') from None
    def show(v):
        try: r = repr(v)
        except Exception: r = '?'
        return r if len(r) < 160 else r[:157] + '...'
    def table(d):
        return [[k, show(v)] for k, v in d.items() if not k.startswith(('__', '.')) and k != 'input'
                and not isinstance(v, (types.FunctionType, types.ModuleType, type))]
    def snap(f, ev, val=None):
        if len(steps) >= KEEP:
            state['cut'] = True
            return
        chain, g = [], f
        while g:
            if g.f_code.co_filename == NAME:
                top = g.f_code.co_name == '<module>'
                chain.append(['全域' if top else g.f_code.co_name + '()', table(g.f_globals if top else g.f_locals)])
            g = g.f_back
        if len(chain) > 6: chain = chain[:4] + [['中間還有 %d 層呼叫' % (len(chain) - 5), []]] + chain[-1:]
        steps.append({'line': f.f_lineno, 'ev': ev, 'val': None if val is None else val, 'frames': chain, 'out': out.tell()})
    def local(f, ev, arg):
        if ev == 'line':
            state['n'] += 1
            if state['n'] > LIMIT: raise Stop('執行超過 30 萬行，已停止')
            if want: snap(f, 'line')
        elif ev == 'return' and want and f.f_code.co_name not in ('<module>', '<listcomp>', '<genexpr>', '<lambda>'):
            snap(f, 'return', show(arg))
        return local
    def tracer(f, ev, arg):
        return local if f.f_code.co_filename == NAME else None
    err, line, old = '', None, (sys.stdout, sys.getrecursionlimit())
    ns = {'__name__': '__main__', 'input': fake_input}
    try:
        code = compile(src, NAME, 'exec')
        sys.stdout = out
        sys.setrecursionlimit(400)
        sys.settrace(tracer)
        exec(code, ns)
    except Stop as e: err = str(e)
    except SyntaxError as e:
        err, line = type(e).__name__ + ': ' + str(e.msg), e.lineno
    except BaseException as e:
        err, t = type(e).__name__ + ': ' + str(e), e.__traceback__
        while t:
            if t.tb_frame.f_code.co_filename == NAME: line = t.tb_lineno
            t = t.tb_next
    finally:
        sys.settrace(None)
        sys.stdout = old[0]
        sys.setrecursionlimit(old[1])
    if want and not steps and not err: err = ''
    return json.dumps({'out': out.getvalue(), 'err': err, 'line': line, 'steps': steps, 'cut': state['cut']})
`;

const LOAD = 90000, WAIT = 20000; // 載入和執行最多等幾毫秒
let ready, frame;
const drop = () => { frame?.remove(); frame = ready = null; };
// 等框裡傳回符合條件的訊息
const answer = (win, test, ms) => new Promise((ok, no) => {
  const done = (f, v) => { clearTimeout(t); window.removeEventListener("message", on); f(v); };
  const on = (e) => { if (e.source === win && e.data && test(e.data)) done(ok, e.data); }, t = setTimeout(() => done(no, new Error("timeout")), ms);
  window.addEventListener("message", on);
});
function load() {
  return ready ||= (async () => {
    frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts"); // 不給 allow-same-origin，框裡就碰不到網站的資料
    frame.hidden = true; frame.title = "直譯器執行環境"; frame.src = new URL("runner-frame.html", document.baseURI).href;
    document.body.append(frame);
    const win = frame.contentWindow;
    await answer(win, (d) => d.hello, LOAD);
    const up = answer(win, (d) => "ready" in d, LOAD);
    win.postMessage({ harness: HARNESS }, "*");
    if (!(await up).ready) throw new Error("載入失敗");
    return win;
  })().catch((e) => { drop(); throw e; });
}
let count = 0;
// 結果來自隔離的框，內容不能信任：只取需要的欄位並轉成固定的型別
const str = (v) => String(v ?? ""), num = (v) => Math.trunc(Number(v)) || 0, arr = (v) => (Array.isArray(v) ? v : []);
const clean = (r) => ({ out: str(r.out), err: str(r.err), line: r.line == null ? null : num(r.line), cut: !!r.cut, steps: arr(r.steps).map((s) => ({ line: num(s?.line), ev: str(s?.ev), val: str(s?.val), out: num(s?.out), frames: arr(s?.frames).map((f) => [str(f?.[0]), arr(f?.[1]).map((x) => [str(x?.[0]), str(x?.[1])])]) })) });
async function run(code, stdin, want) {
  const win = await load(), id = ++count, back = answer(win, (d) => d.id === id, WAIT);
  win.postMessage({ id, code, stdin, want }, "*");
  let d;
  try { d = await back; } catch { drop(); return clean({ err: "執行超過 20 秒，已停止" }); }
  if (typeof d.json !== "string") { drop(); throw new Error("執行失敗"); }
  return clean(JSON.parse(d.json));
}

function mount(el, { code, stdin = "" }) {
  el.innerHTML = `<div class="runner"><div class="edit"><pre class="nums" aria-hidden="true"></pre>
      <textarea class="src" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" aria-label="Python 程式碼"></textarea></div>
    <label class="stdin">輸入資料<textarea rows="2" spellcheck="false"></textarea></label>
    <div class="rbtns"><button type="button" class="go-run">執行</button><button type="button" class="go-step">逐步執行</button><button type="button" class="go-reset">還原程式碼</button></div>
    <p class="rstate" role="status"></p><div class="rout"></div></div>`;
  const $ = (s) => el.querySelector(s), src = $(".src"), nums = $(".nums"), inp = $(".stdin textarea"), state = $(".rstate"), box = $(".rout");
  const number = () => {
    const n = src.value.split("\n").length;
    nums.textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n");
    src.rows = Math.min(26, Math.max(4, n + 1));
    $(".stdin").hidden = !/\binput\s*\(/.test(src.value);
  };
  const reset = () => { src.value = code; inp.value = stdin; box.innerHTML = ""; state.textContent = ""; number(); };
  src.oninput = number;
  src.onscroll = () => { nums.scrollTop = src.scrollTop; };
  // Tab 縮排四格；按過 Esc 後，Tab 恢復成移到下一個按鈕
  let free = false;
  src.onfocus = () => { free = false; };
  src.onkeydown = (e) => {
    if (e.key === "Escape") { free = true; return; }
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const a = src.selectionStart, b = src.selectionEnd, v = src.value, bol = v.lastIndexOf("\n", a - 1) + 1;
    const put = (t, from = a) => { src.setRangeText(t, from, b, "end"); number(); };
    if (e.key === "Tab" && !free) {
      e.preventDefault();
      if (!e.shiftKey) return put("    ");
      const cut = v.slice(bol).match(/^ {0,4}/)[0].length;
      if (cut) { src.setRangeText("", bol, bol + cut, "preserve"); number(); }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const cur = v.slice(bol, a), pad = cur.match(/^ */)[0];
      put("\n" + pad + (/:\s*(#.*)?$/.test(cur) ? "    " : ""));
    }
  };
  $(".go-reset").onclick = reset;
  const go = async (want) => {
    const btns = el.querySelectorAll(".rbtns button");
    btns.forEach((b) => { b.disabled = true; });
    state.textContent = ready ? "執行中" : "載入 Python 中";
    try {
      const text = src.value, r = await run(text, inp.value, want);
      state.textContent = "";
      want && r.steps.length ? stepper(box, text, r) : (box.innerHTML = result(r));
      box.scrollIntoView?.({ block: "nearest" });
    } catch { state.textContent = "Python 載入失敗，請檢查網路後重試"; }
    btns.forEach((b) => { b.disabled = false; });
  };
  $(".go-run").onclick = () => go(false);
  $(".go-step").onclick = () => go(true);
  reset();
}
const fail = (r) => (r.err ? `<p class="rerr">${r.line ? `第 ${esc(r.line)} 行：` : ""}${esc(r.err)}</p>` : "");
const result = (r) => `<h4>執行結果</h4>${r.out ? `<pre class="screen">${esc(r.out)}</pre>` : r.err ? "" : `<p>沒有輸出</p>`}${fail(r)}`;

function stepper(box, text, r) {
  const n = r.steps.length, chars = [...r.out];
  box.innerHTML = `<h4>逐步執行</h4><div class="sbar"><button type="button" data-d="-1">上一步</button><button type="button" data-d="1">下一步</button>
      <input type="range" min="0" max="${n}" value="0" aria-label="步驟"><span></span></div>
    ${r.cut ? `<p>僅顯示前 ${n} 步</p>` : ""}
    <div class="sgrid"><ol class="code">${text.split("\n").map((l) => `<li>${esc(l) || " "}</li>`).join("")}</ol><div class="vars"></div></div>
    <h4>輸出</h4><pre class="screen"></pre><div class="sfail"></div>`;
  const $ = (s) => box.querySelector(s), range = $("input"), li = box.querySelectorAll(".code li");
  let prev = {};
  const show = (i) => {
    const s = r.steps[i], end = i >= n;
    li.forEach((x, k) => { x.className = s && k === s.line - 1 ? "now" : ""; });
    if (s) { const o = $(".code"), x = li[s.line - 1]; if (x && (x.offsetTop < o.scrollTop || x.offsetTop + x.offsetHeight > o.scrollTop + o.clientHeight)) o.scrollTop = x.offsetTop - o.clientHeight / 2; }
    $(".sbar span").textContent = end ? (r.cut ? "已達上限" : "執行結束") : `第 ${i + 1} / ${n} 步`;
    const now = {};
    $(".vars").innerHTML = end ? "" : `<p>${s.ev === "return" ? `${esc(s.frames[0][0])} 回傳 <b>${esc(s.val)}</b>` : `第 ${s.line} 行`}</p>` + s.frames.map(([name, vs], d) => {
      const depth = s.frames.length - d;
      return `<table><caption>${esc(name)}</caption>${vs.map(([k, v]) => { const id = `${depth}|${name}|${k}`; now[id] = v; return `<tr class="${id in prev && prev[id] !== v || !(id in prev) && i ? "chg" : ""}"><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`; }).join("")}</table>`;
    }).join("");
    prev = now;
    $(".screen").textContent = end ? r.out : chars.slice(0, s.out).join("");
    $(".sfail").innerHTML = end && !r.cut ? fail(r) : "";
    box.querySelector("[data-d='-1']").disabled = i <= 0; box.querySelector("[data-d='1']").disabled = end;
  };
  range.oninput = () => show(+range.value);
  box.querySelectorAll("[data-d]").forEach((b) => { b.onclick = () => { range.value = +range.value + +b.dataset.d; show(+range.value); }; });
  show(0);
}
return { mount, run, HARNESS };
})();
