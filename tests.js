// Bài kiểm tra — tab "Kiểm tra".
// Giáo viên (tài khoản hanghang) soạn đề, mở/đóng bài, xem và sửa điểm. Học sinh không cần đăng nhập: điền họ tên rồi làm bài.
// Đáp án nằm trong bảng test_keys chỉ giáo viên đọc được; điểm do hàm submit_attempt chấm trên máy chủ (supabase/tests.sql).
// Không có cấu hình Supabase, hoặc địa chỉ có ?demo=1: chạy CHẾ ĐỘ THỬ, lưu trên trình duyệt này.
import { SUPABASE_URL, SUPABASE_ANON_KEY, TEACHER_USERNAME, TEACHER_EMAIL_DOMAIN } from "./notes-config.js";

const libsP = () => import("./vendor/notes-libs.js");
const TEACHER_EMAIL = `${TEACHER_USERNAME}@${TEACHER_EMAIL_DOMAIN}`;
const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY || new URLSearchParams(location.search).has("demo");
const LETTERS = "ABCDE", MAX_OPTS = 5;
const BLANK = /_{3,}/g;                       // "___" trong đề = một chỗ trống
const CUR_KEY = "minna36-test-current";       // lượt đang làm dở (để tải lại trang không mất bài)
const DONE_KEY = "minna36-test-done";         // các lượt đã nộp trên trình duyệt này

// ---------- tiện ích ----------
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const sid = () => Math.random().toString(36).slice(2, 8);
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const num = v => { const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; };
const fmtPts = n => String(Math.round((+n || 0) * 100) / 100).replace(".", ",");
const fmtDT = iso => { if (!iso) return ""; const d = new Date(iso); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const splitAccept = s => String(s || "").split(/[;；\n]/).map(x => x.trim()).filter(Boolean);
const blanksIn = p => (String(p || "").match(BLANK) || []).length;
// giống public._norm trong tests.sql
const norm = s => String(s ?? "").normalize("NFKC").replace(/[\s　。、.,!?「」『』]/g, "").toLowerCase();

// chấm điểm — bản JS giống hệt public._grade (chỉ dùng cho chế độ thử; bản thật chấm trên máy chủ)
function gradeJS(key, answers) {
  const detail = {}; let score = 0, max = 0, pending = false;
  for (const [qid, k] of Object.entries(key || {})) {
    const a = (answers || {})[qid]; let earned = 0, mx = 0, pend = false;
    if (k.pts && typeof k.pts === "object") {   // câu chọn đáp án (pts là bảng điểm theo đáp án)
      mx = Object.values(k.pts).reduce((s, v) => s + +v, 0);
      if (Array.isArray(a) && (k.multi || a.length <= 1)) earned = [...new Set(a)].reduce((s, x) => s + (k.pts[x] != null ? +k.pts[x] : 0), 0);
    } else if (k.blanks) {
      k.blanks.forEach((b, i) => { mx += +b.pts || 0; const g = Array.isArray(a) ? a[i] : null; if (norm(g) && (b.accept || []).some(x => norm(x) === norm(g))) earned += +b.pts || 0; });
    } else {
      mx = +k.pts || 0; const g = typeof a === "string" ? a : null;
      if (!(k.accept || []).length) pend = true; else if (norm(g) && k.accept.some(x => norm(x) === norm(g))) earned = mx;
    }
    detail[qid] = { earned, max: mx, pending: pend }; score += earned; max += mx; pending = pending || pend;
  }
  return { score, max, pending, detail };
}

// ---------- kho dữ liệu ----------
const tableMissing = e => /does not exist|could not find the (table|function)|PGRST20[25]|42P01|42883/i.test(String(e?.message || e) + " " + (e?.code || ""));

async function supabaseStore() {
  const { createClient } = await libsP();
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); if (error) throw new Error(error.message); return data; };
  return {
    demo: false,
    async isTeacher() { const { data } = await sb.auth.getSession(); return (data.session?.user?.email || "") === TEACHER_EMAIL; },
    async signIn(username, password) {
      const { error } = await sb.auth.signInWithPassword({ email: `${username.trim().toLowerCase()}@${TEACHER_EMAIL_DOMAIN}`, password });
      if (error) throw new Error("Sai tên đăng nhập hoặc mật khẩu.");
    },
    async signOut() { await sb.auth.signOut(); },
    async tests() { return ok(await sb.from("tests").select("*").order("created_at", { ascending: false })); },
    async key(id) { const r = ok(await sb.from("test_keys").select("key").eq("test_id", id).maybeSingle()); return r?.key || {}; },
    async saveTest(t, key) {
      const row = { title: t.title, description: t.description, time_limit: t.time_limit, questions: t.questions, updated_at: new Date().toISOString() };
      const saved = t.id ? ok(await sb.from("tests").update(row).eq("id", t.id).select().single()) : ok(await sb.from("tests").insert(row).select().single());
      ok(await sb.from("test_keys").upsert({ test_id: saved.id, key }));
      return saved;
    },
    async setOpen(id, is_open) { ok(await sb.from("tests").update({ is_open }).eq("id", id)); },
    async deleteTest(id) { ok(await sb.from("tests").delete().eq("id", id)); },
    async counts() { const rows = ok(await sb.from("submissions").select("test_id,submitted_at")); return rows; },
    async submissions(id) { return ok(await sb.from("submissions").select("*").eq("test_id", id).order("started_at", { ascending: false })); },
    async updateSubmission(id, patch) { ok(await sb.from("submissions").update(patch).eq("id", id)); },
    async deleteSubmission(id) { ok(await sb.from("submissions").delete().eq("id", id)); },
    async start(testId, name) { return rpc("start_attempt", { p_test: testId, p_name: name }); },
    async submit(id, answers) { return rpc("submit_attempt", { p_id: id, p_answers: answers }); },
    async attempt(id) { return rpc("get_attempt", { p_id: id }); },
  };
}

function demoStore() {
  const KEY = "minna36-tests-demo", ROLE = "minna36-notes-demo-role";
  const db = () => lsGet(KEY, { tests: [], keys: {}, subs: [] });
  const put = d => lsSet(KEY, d);
  const now = () => new Date().toISOString();
  return {
    demo: true,
    async isTeacher() { try { return sessionStorage.getItem(ROLE) === "teacher"; } catch (e) { return false; } },
    async signIn(u) { if (u.trim().toLowerCase() !== TEACHER_USERNAME) throw new Error("Sai tên đăng nhập hoặc mật khẩu."); try { sessionStorage.setItem(ROLE, "teacher"); } catch (e) {} },
    async signOut() { try { sessionStorage.removeItem(ROLE); } catch (e) {} },
    async tests() { const d = db(), t = await this.isTeacher(); return d.tests.filter(x => t || x.is_open).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
    async key(id) { return db().keys[id] || {}; },
    async saveTest(t, key) {
      const d = db(); let row = d.tests.find(x => x.id === t.id);
      if (!row) { row = { id: uid(), is_open: false, created_at: now() }; d.tests.push(row); }
      Object.assign(row, { title: t.title, description: t.description, time_limit: t.time_limit, questions: t.questions, updated_at: now() });
      d.keys[row.id] = key; put(d); return row;
    },
    async setOpen(id, v) { const d = db(); d.tests.find(x => x.id === id).is_open = v; put(d); },
    async deleteTest(id) { const d = db(); d.tests = d.tests.filter(x => x.id !== id); delete d.keys[id]; d.subs = d.subs.filter(s => s.test_id !== id); put(d); },
    async counts() { return db().subs.map(s => ({ test_id: s.test_id, submitted_at: s.submitted_at })); },
    async submissions(id) { return db().subs.filter(s => s.test_id === id).sort((a, b) => b.started_at.localeCompare(a.started_at)); },
    async updateSubmission(id, patch) { const d = db(); Object.assign(d.subs.find(s => s.id === id), patch); put(d); },
    async deleteSubmission(id) { const d = db(); d.subs = d.subs.filter(s => s.id !== id); put(d); },
    async start(testId, name) {
      const d = db(), t = d.tests.find(x => x.id === testId);
      if (!t || !t.is_open) throw new Error("Bài kiểm tra này đang đóng.");
      const n = name.trim(); if (!n || n.length > 80) throw new Error("Họ tên phải có từ 1 đến 80 ký tự.");
      const s = { id: uid(), test_id: testId, student_name: n, answers: {}, adjust: {}, started_at: now(), submitted_at: null, late: false };
      d.subs.push(s); put(d); return { id: s.id, started_at: s.started_at, time_limit: t.time_limit };
    },
    async submit(id, answers) {
      const d = db(), s = d.subs.find(x => x.id === id);
      if (!s) throw new Error("Không tìm thấy lượt làm bài."); if (s.submitted_at) throw new Error("Bài này đã nộp rồi.");
      const t = d.tests.find(x => x.id === s.test_id);
      if (!t.is_open) throw new Error("Bài kiểm tra đã đóng nên không nộp được nữa. Báo giáo viên mở lại bài.");
      const key = d.keys[t.id] || {}, r = gradeJS(key, answers);
      const late = !!t.time_limit && Date.now() > new Date(s.started_at).getTime() + (t.time_limit + 1) * 60000;
      Object.assign(s, { answers, result: r, score: r.score, max_score: r.max, final_score: r.score, submitted_at: now(), late });
      put(d); return { ...r, key, late, final: r.score, adjust: {} };
    },
    async attempt(id) {
      const d = db(), s = d.subs.find(x => x.id === id);
      if (!s || !s.submitted_at) throw new Error("Chưa có kết quả cho lượt làm bài này.");
      const t = d.tests.find(x => x.id === s.test_id) || { questions: [] };
      return { ...s.result, key: d.keys[s.test_id] || {}, late: s.late, final: s.final_score, adjust: s.adjust, answers: s.answers, name: s.student_name,
        submitted_at: s.submitted_at, test: { id: t.id, title: t.title, description: t.description, questions: t.questions } };
    },
  };
}

// ---------- trạng thái ----------
let ctx = null;

export async function mount(view, bar, helpers) {
  unmount();
  const c = ctx = { view, bar, h: helpers || {}, store: null, teacher: false, tests: [], counts: {}, mode: "list", timerT: null, confirmT: null };
  injectStyle();
  view.innerHTML = `<div class="kt-loading">Đang tải bài kiểm tra…</div>`;
  try { c.store = DEMO ? demoStore() : await supabaseStore(); }
  catch (e) { if (ctx === c) view.innerHTML = errorCard("Chưa tải được phần kiểm tra", "Kiểm tra kết nối mạng rồi mở lại tab. Chi tiết: " + esc(e.message || e)); return; }
  if (ctx !== c) return;
  c.teacher = await c.store.isTeacher();
  const cur = lsGet(CUR_KEY, null);
  if (cur && !c.teacher) return resumeAttempt(cur);
  await showList();
}

export function unmount() {
  const c = ctx; if (!c) return;
  clearInterval(c.timerT); clearTimeout(c.confirmT);
  if (c.beforeUnload) removeEventListener("beforeunload", c.beforeUnload);
  ctx = null;
}

const toast = m => (ctx?.h.toast ? ctx.h.toast(m) : console.log(m));
const errorCard = (title, body, retry) => `<div class="card"><h2>${title}</h2><p class="foot">${body}</p>${retry ? `<div class="actions"><button type="button" class="btn" id="kt-retry">Thử lại</button></div>` : ""}</div>`;
function explain(e) {
  const m = String(e?.message || e);
  if (tableMissing(e)) return "Supabase chưa có bảng bài kiểm tra. Giáo viên cần chạy file <b>supabase/tests.sql</b> trong SQL Editor của Supabase (một lần) rồi tải lại trang.";
  if (/fetch|network|load failed|timeout/i.test(m) || !navigator.onLine) return "Không kết nối được máy chủ. Có thể máy đang mất mạng hoặc project Supabase đang tạm dừng.";
  return esc(m);
}
function setBar(left, right) { ctx.bar.innerHTML = `<div class="tleft">${left}</div>${right ? `<div class="tright">${right}</div>` : ""}`; }
function teacherBar(extraLeft = "") {
  const c = ctx;
  const right = c.teacher
    ? `<button type="button" class="tbtn" id="kt-new">+ Bài kiểm tra mới</button><button type="button" class="tbtn" id="kt-out">Đăng xuất</button>`
    : `<button type="button" class="tbtn" id="kt-login">Giáo viên đăng nhập</button>`;
  setBar(extraLeft || `<span class="tnote">${c.teacher ? "Đang đăng nhập giáo viên: soạn đề, mở/đóng bài và xem điểm." : "Chọn bài đang mở, điền họ tên rồi làm bài."}</span>`, right);
  const q = id => c.bar.querySelector(id);
  if (q("#kt-new")) q("#kt-new").onclick = () => openEditor(null);
  if (q("#kt-out")) q("#kt-out").onclick = async () => { await c.store.signOut(); c.teacher = false; toast("Đã đăng xuất."); showList(); };
  if (q("#kt-login")) q("#kt-login").onclick = openLogin;
}

// ---------- danh sách bài ----------
async function showList() {
  const c = ctx; c.mode = "list"; clearInterval(c.timerT);
  teacherBar();
  c.view.innerHTML = `<div class="kt-loading">Đang tải danh sách bài…</div>`;
  try {
    c.tests = await c.store.tests();
    if (c.teacher) {
      c.counts = {};
      for (const r of await c.store.counts()) { const x = c.counts[r.test_id] ||= { done: 0, doing: 0 }; r.submitted_at ? x.done++ : x.doing++; }
    }
  } catch (e) {
    if (ctx !== c) return;
    c.view.innerHTML = errorCard("Chưa đọc được bài kiểm tra", explain(e), true);
    c.view.querySelector("#kt-retry").onclick = showList; return;
  }
  if (ctx !== c) return;
  const demo = c.store.demo ? `<div class="kt-demo"><b>Chế độ thử</b> · dữ liệu chỉ lưu trên trình duyệt này. Đăng nhập giáo viên bằng tên <b>${esc(TEACHER_USERNAME)}</b> (mật khẩu bất kỳ) để thử soạn đề.</div>` : "";
  const total = t => (t.questions || []).reduce((s, q) => s + (+q.max || 0), 0);
  const meta = t => `${(t.questions || []).length} câu · ${fmtPts(total(t))} điểm · ${t.time_limit ? `${t.time_limit} phút` : "không giới hạn thời gian"}`;
  let html = demo;
  if (c.teacher) {
    html += c.tests.length ? `<div class="kt-grid">${c.tests.map(t => {
      const n = c.counts[t.id] || { done: 0, doing: 0 };
      return `<article class="kt-card">
        <div class="kt-card-top"><span class="kt-pill ${t.is_open ? "on" : ""}">${t.is_open ? "Đang mở" : "Đã đóng"}</span><span class="kt-meta">${n.done} bài nộp${n.doing ? ` · ${n.doing} đang làm` : ""}</span></div>
        <h3>${esc(t.title || "(chưa đặt tên)")}</h3>${t.description ? `<p class="kt-desc">${esc(t.description)}</p>` : ""}
        <p class="kt-meta">${meta(t)}</p>
        <div class="kt-actions">
          <button type="button" class="btn sm" data-open="${t.id}">${t.is_open ? "Đóng bài" : "Mở bài"}</button>
          <button type="button" class="btn sm ghost" data-res="${t.id}">Kết quả (${n.done})</button>
          <button type="button" class="btn sm ghost" data-edit="${t.id}">Sửa đề</button>
          <button type="button" class="btn sm ghost kt-danger-q" data-del="${t.id}">Xoá</button>
        </div></article>`;
    }).join("")}</div>` : `<div class="card kt-empty"><h2>Chưa có bài kiểm tra nào</h2><p class="foot">Bấm “+ Bài kiểm tra mới” để soạn đề đầu tiên. Bài mới tạo ở trạng thái đóng; soạn xong thì bấm “Mở bài” để học sinh làm.</p></div>`;
  } else {
    const done = lsGet(DONE_KEY, []);
    html += c.tests.length ? `<div class="kt-grid">${c.tests.map(t => `<article class="kt-card">
        <div class="kt-card-top"><span class="kt-pill on">Đang mở</span></div>
        <h3>${esc(t.title || "Bài kiểm tra")}</h3>${t.description ? `<p class="kt-desc">${esc(t.description)}</p>` : ""}
        <p class="kt-meta">${meta(t)}</p>
        <div class="kt-actions"><button type="button" class="btn" data-take="${t.id}">Làm bài</button></div></article>`).join("")}</div>`
      : `<div class="card kt-empty"><h2>Hiện chưa có bài kiểm tra nào đang mở</h2><p class="foot">Khi giáo viên mở bài, bài sẽ hiện ở đây. Tải lại trang để kiểm tra.</p></div>`;
    if (done.length) html += `<section class="lesson kt-done"><h3>Bài bạn đã làm trên máy này</h3><ul class="kt-done-list">${done.slice(0, 20).map(d =>
      `<li><button type="button" class="kt-done-btn" data-view="${d.id}"><b>${esc(d.title)}</b><span>${esc(d.name)} · ${fmtDT(d.at)}</span><span class="kt-done-score">${fmtPts(d.score)}/${fmtPts(d.max)}</span></button></li>`).join("")}</ul></section>`;
  }
  c.view.innerHTML = `<div class="kt-page">${html}</div>`;
  const on = (sel, fn) => c.view.querySelectorAll(sel).forEach(b => b.onclick = () => fn(b.dataset[Object.keys(b.dataset)[0]], b));
  on("[data-take]", id => askName(c.tests.find(t => t.id === id)));
  on("[data-view]", id => showAttempt(id));
  on("[data-edit]", id => openEditor(c.tests.find(t => t.id === id)));
  on("[data-res]", id => showResults(c.tests.find(t => t.id === id)));
  on("[data-open]", async id => {
    const t = c.tests.find(x => x.id === id);
    if (!t.is_open && !(t.questions || []).length) { toast("Đề chưa có câu nào. Sửa đề trước khi mở bài."); return; }
    try { await c.store.setOpen(id, !t.is_open); toast(t.is_open ? "Đã đóng bài: học sinh không nộp được nữa." : "Đã mở bài: học sinh thấy bài này ngay."); showList(); }
    catch (e) { toast("Chưa đổi được: " + explain(e)); }
  });
  on("[data-del]", async (id, b) => {
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Bấm lần nữa để xoá cả đề và bài làm"; b.classList.add("kt-danger"); clearTimeout(c.confirmT); c.confirmT = setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = "Xoá"; b.classList.remove("kt-danger"); } }, 5000); return; }
    try { await c.store.deleteTest(id); toast("Đã xoá bài kiểm tra."); showList(); } catch (e) { toast("Chưa xoá được: " + explain(e)); }
  });
}

// ---------- học sinh: điền tên → làm bài → nộp → xem điểm ----------
function askName(t) {
  const c = ctx; c.mode = "name";
  setBar(`<button type="button" class="tbtn" id="kt-back">← Danh sách bài</button>`, "");
  c.bar.querySelector("#kt-back").onclick = showList;
  const total = (t.questions || []).reduce((s, q) => s + (+q.max || 0), 0);
  c.view.innerHTML = `<form class="card kt-start" id="kt-start" novalidate>
      <h2>${esc(t.title || "Bài kiểm tra")}</h2>
      ${t.description ? `<p class="kt-desc">${esc(t.description)}</p>` : ""}
      <ul class="kt-facts"><li><b>${(t.questions || []).length}</b> câu</li><li><b>${fmtPts(total)}</b> điểm</li><li>${t.time_limit ? `<b>${t.time_limit}</b> phút, hết giờ bài tự nộp` : "Không giới hạn thời gian"}</li></ul>
      <label class="kt-field" for="kt-name"><span>Họ và tên</span><input id="kt-name" autocomplete="name" maxlength="80" required placeholder="Ví dụ: Nguyễn Văn A" value="${esc(lsGet("minna36-test-name", ""))}"></label>
      <p class="kt-err" id="kt-err" role="alert"></p>
      <div class="actions"><button type="submit" class="btn" id="kt-go">Bắt đầu làm bài</button></div>
      <p class="foot">Điểm và đáp án đúng hiện ngay sau khi bạn nộp bài.</p>
    </form>`;
  const f = c.view.querySelector("form"), inp = f.querySelector("#kt-name"); inp.focus();
  f.onsubmit = async e => {
    e.preventDefault();
    const name = inp.value.trim(), err = f.querySelector("#kt-err"), go = f.querySelector("#kt-go");
    if (!name) { err.textContent = "Nhập họ và tên trước khi làm bài."; inp.setAttribute("aria-invalid", "true"); inp.focus(); return; }
    go.disabled = true; go.textContent = "Đang bắt đầu…"; err.textContent = "";
    try {
      const r = await c.store.start(t.id, name);
      lsSet("minna36-test-name", name);
      const started = Date.now();
      const cur = { id: r.id, test: t, name, answers: {}, deadline: r.time_limit ? started + r.time_limit * 60000 : null };
      lsSet(CUR_KEY, cur); takeTest(cur);
    } catch (ex) { err.textContent = explain(ex).replace(/<[^>]+>/g, ""); go.disabled = false; go.textContent = "Bắt đầu làm bài"; }
  };
}

function resumeAttempt(cur) { takeTest(cur); toast("Đang tiếp tục bài bạn làm dở."); }

function answerHTML(q, a, i) {
  const num = `<span class="kt-qn">Câu ${i + 1}</span><span class="kt-qp">${fmtPts(q.max)} điểm</span>`;
  if (q.type === "choice") {
    const sel = Array.isArray(a) ? a : [];
    return `<fieldset class="kt-q" data-q="${q.id}"><legend>${num}${q.multi ? `<span class="kt-hint">Chọn một hoặc nhiều đáp án</span>` : ""}</legend>
      <div class="kt-prompt">${esc(q.prompt)}</div>
      <div class="kt-opts">${(q.options || []).map((o, j) => `<label class="kt-opt"><input type="${q.multi ? "checkbox" : "radio"}" name="q-${q.id}" value="${o.id}"${sel.includes(o.id) ? " checked" : ""}>
        <span class="kt-letter">${LETTERS[j]}</span><span class="kt-otext">${esc(o.text)}</span></label>`).join("")}</div></fieldset>`;
  }
  if (q.type === "fill") {
    const vals = Array.isArray(a) ? a : []; let k = 0;
    const body = esc(q.prompt).replace(BLANK, () => { const n = k++; return `<input class="kt-blank" data-b="${n}" aria-label="Chỗ trống ${n + 1}" value="${esc(vals[n] || "")}" autocomplete="off" spellcheck="false">`; });
    return `<fieldset class="kt-q" data-q="${q.id}"><legend>${num}<span class="kt-hint">Điền vào chỗ trống</span></legend><div class="kt-prompt kt-fill">${body}</div></fieldset>`;
  }
  return `<fieldset class="kt-q" data-q="${q.id}"><legend>${num}<span class="kt-hint">Tự luận</span></legend>
    <label class="kt-prompt" for="t-${q.id}">${esc(q.prompt)}</label>
    <textarea id="t-${q.id}" class="kt-text" rows="3" spellcheck="false">${esc(typeof a === "string" ? a : "")}</textarea></fieldset>`;
}

function takeTest(cur) {
  const c = ctx; c.mode = "take";
  const t = cur.test, qs = t.questions || [];
  setBar(`<span class="tnote"><b>${esc(cur.name)}</b> · ${esc(t.title || "Bài kiểm tra")}</span>`, `<span class="kt-timer" id="kt-timer" aria-live="off"></span>`);
  c.view.innerHTML = `<form class="kt-take" id="kt-take" novalidate>
      ${qs.map((q, i) => answerHTML(q, cur.answers[q.id], i)).join("")}
      <div class="card kt-submit"><p class="foot" id="kt-left"></p><p class="kt-err" id="kt-err" role="alert"></p>
        <div class="actions"><button type="submit" class="btn" id="kt-send">Nộp bài</button></div></div>
    </form>`;
  const form = c.view.querySelector("form");
  const read = () => {
    const out = {};
    for (const q of qs) {
      const fs = form.querySelector(`[data-q="${q.id}"]`);
      if (q.type === "choice") out[q.id] = [...fs.querySelectorAll("input:checked")].map(x => x.value);
      else if (q.type === "fill") out[q.id] = [...fs.querySelectorAll(".kt-blank")].map(x => x.value);
      else out[q.id] = fs.querySelector("textarea").value;
    }
    return out;
  };
  const blank = a => a == null || (Array.isArray(a) ? !a.some(x => String(x).trim()) : !String(a).trim());
  const updateLeft = () => { const n = qs.filter(q => blank(cur.answers[q.id])).length; c.view.querySelector("#kt-left").textContent = n ? `Còn ${n}/${qs.length} câu chưa làm.` : `Đã làm đủ ${qs.length} câu.`; };
  form.addEventListener("input", () => { cur.answers = read(); lsSet(CUR_KEY, cur); updateLeft(); });
  updateLeft();
  let sending = false;
  const send = async auto => {
    if (sending) return; sending = true;
    const btn = c.view.querySelector("#kt-send"), err = c.view.querySelector("#kt-err");
    cur.answers = read(); lsSet(CUR_KEY, cur);
    btn.disabled = true; btn.textContent = "Đang nộp…"; err.textContent = "";
    try {
      const r = await c.store.submit(cur.id, cur.answers);
      clearInterval(c.timerT); lsSet(CUR_KEY, null);
      const done = lsGet(DONE_KEY, []); done.unshift({ id: cur.id, title: t.title, name: cur.name, at: new Date().toISOString(), score: r.final ?? r.score, max: r.max }); lsSet(DONE_KEY, done.slice(0, 50));
      if (auto) toast("Hết giờ, bài đã được nộp tự động.");
      showResult({ ...r, answers: cur.answers, name: cur.name, test: t });
    } catch (e) {
      sending = false; btn.disabled = false; btn.textContent = "Nộp lại";
      err.textContent = (explain(e).replace(/<[^>]+>/g, "")) + " Bài làm vẫn được giữ trên máy này.";
      if (/đã nộp/i.test(String(e.message))) { lsSet(CUR_KEY, null); }
      if (/không tìm thấy lượt/i.test(String(e.message))) {   // giáo viên đã xoá bài kiểm tra trong lúc đang làm
        lsSet(CUR_KEY, null); clearInterval(c.timerT);
        if (c.beforeUnload) removeEventListener("beforeunload", c.beforeUnload);
        toast("Bài kiểm tra này đã bị giáo viên xoá nên không nộp được."); return showList();
      }
    }
  };
  form.onsubmit = e => {
    e.preventDefault();
    const n = qs.filter(q => blank(cur.answers[q.id])).length, btn = c.view.querySelector("#kt-send");
    if (n && !btn.dataset.sure) { btn.dataset.sure = "1"; btn.textContent = `Còn ${n} câu chưa làm — bấm lần nữa để nộp`; clearTimeout(c.confirmT); c.confirmT = setTimeout(() => { if (btn.isConnected && !sending) { delete btn.dataset.sure; btn.textContent = "Nộp bài"; } }, 6000); return; }
    send(false);
  };
  // đồng hồ đếm ngược
  clearInterval(c.timerT);
  const tEl = c.bar.querySelector("#kt-timer");
  if (cur.deadline) {
    const tick = () => {
      const left = Math.max(0, cur.deadline - Date.now()), m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
      tEl.textContent = `Còn ${m}:${String(s).padStart(2, "0")}`; tEl.classList.toggle("warn", left < 60000);
      if (left <= 0) { clearInterval(c.timerT); send(true); }
    };
    tick(); c.timerT = setInterval(tick, 1000);
  } else tEl.textContent = "Không giới hạn thời gian";
  c.beforeUnload = e => { if (ctx?.mode === "take") { e.preventDefault(); e.returnValue = ""; } };
  addEventListener("beforeunload", c.beforeUnload);
}

// hiển thị đáp án đúng của một câu (từ key)
function keyText(q, k) {
  if (!k) return "";
  if (q.type === "choice") return (q.options || []).map((o, j) => k.pts && k.pts[o.id] != null ? `${LETTERS[j]}. ${esc(o.text)}` : null).filter(Boolean).join("<br>");
  if (q.type === "fill") return (k.blanks || []).map((b, i) => `(${i + 1}) ${esc((b.accept || []).join(" / "))}`).join("<br>");
  return (k.accept || []).length ? esc(k.accept.join(" / ")) : "<i>Giáo viên chấm tay</i>";
}
function givenText(q, a) {
  if (q.type === "choice") { const s = Array.isArray(a) ? a : []; return s.length ? (q.options || []).map((o, j) => s.includes(o.id) ? `${LETTERS[j]}. ${esc(o.text)}` : null).filter(Boolean).join("<br>") : "<i>Không chọn</i>"; }
  if (q.type === "fill") { const s = Array.isArray(a) ? a : []; return s.length && s.some(x => String(x).trim()) ? s.map((x, i) => `(${i + 1}) ${esc(x) || "<i>trống</i>"}`).join("<br>") : "<i>Không điền</i>"; }
  return typeof a === "string" && a.trim() ? esc(a).replace(/\n/g, "<br>") : "<i>Không trả lời</i>";
}

function showResult(r) {
  const c = ctx; c.mode = "result";
  if (c.beforeUnload) removeEventListener("beforeunload", c.beforeUnload);
  setBar(`<button type="button" class="tbtn" id="kt-back">← Danh sách bài</button>`, "");
  c.bar.querySelector("#kt-back").onclick = showList;
  const t = r.test || {}, qs = t.questions || [], det = r.detail || {}, adj = r.adjust || {};
  const final = r.final ?? r.score, max = r.max || 0, pct = max ? final / max : 0;
  const pendingQ = qs.filter(q => det[q.id]?.pending && adj[q.id] == null).length;
  c.view.innerHTML = `<div class="card kt-result">
      <div class="hanko${pct >= 0.7 ? "" : " retry"}" aria-hidden="true">${pct >= 0.7 ? "合格" : "再挑戦"}</div>
      <div class="meta"><span class="tag">${esc(t.title || "Bài kiểm tra")}</span><span>${esc(r.name || "")}</span></div>
      <div class="result-score"><strong>${fmtPts(final)}/${fmtPts(max)}</strong><span>điểm${max ? ` · ${Math.round(pct * 100)}%` : ""}</span></div>
      ${r.late ? `<p class="kt-warn">Bài nộp sau khi hết giờ.</p>` : ""}
      ${pendingQ ? `<p class="kt-warn">${pendingQ} câu tự luận đang chờ giáo viên chấm, điểm có thể tăng thêm. Mở lại bài này ở tab Kiểm tra để xem điểm mới.</p>` : ""}
    </div>
    <div class="kt-review">${qs.map((q, i) => {
      const d = det[q.id] || { earned: 0, max: q.max }, got = adj[q.id] != null ? +adj[q.id] : d.earned;
      const state = d.pending && adj[q.id] == null ? "pending" : got >= d.max && d.max > 0 ? "right" : got > 0 ? "part" : "wrong";
      return `<section class="kt-rq ${state}">
        <div class="kt-rq-head"><span class="kt-qn">Câu ${i + 1}</span><span class="kt-score">${state === "pending" ? "Chờ chấm" : `${fmtPts(got)}/${fmtPts(d.max)} điểm`}</span></div>
        <div class="kt-prompt">${esc(q.prompt).replace(BLANK, "<u>　　　</u>")}</div>
        <div class="kt-cmp"><div><small>Bạn trả lời</small><div>${givenText(q, (r.answers || {})[q.id])}</div></div>
          <div><small>Đáp án đúng</small><div>${keyText(q, (r.key || {})[q.id])}</div></div></div></section>`;
    }).join("")}</div>`;
}

async function showAttempt(id) {
  const c = ctx; c.view.innerHTML = `<div class="kt-loading">Đang tải kết quả…</div>`;
  try { const r = await c.store.attempt(id); if (ctx === c) showResult(r); }
  catch (e) {
    if (ctx !== c) return;
    // bài kiểm tra (hoặc lượt làm) đã bị giáo viên xoá: bỏ khỏi danh sách trên máy này
    if (/chưa có kết quả|không tìm thấy/i.test(String(e.message || e))) {
      lsSet(DONE_KEY, lsGet(DONE_KEY, []).filter(d => d.id !== id));
      toast("Bài này đã bị giáo viên xoá nên không xem lại được nữa. Đã bỏ khỏi danh sách.");
      return showList();
    }
    c.view.innerHTML = errorCard("Chưa xem được kết quả", explain(e), true); c.view.querySelector("#kt-retry").onclick = () => showAttempt(id);
  }
}

// ---------- giáo viên: soạn đề ----------
function newQ(type) {
  const q = { id: sid(), type, prompt: "", pts: 1 };
  if (type === "choice") Object.assign(q, { multi: false, options: [0, 1, 2, 3].map(() => ({ id: sid(), text: "", correct: false, pts: 1 })) });
  if (type === "fill") Object.assign(q, { prompt: "", blanks: [] });
  if (type === "text") Object.assign(q, { accept: "" });
  return q;
}
// ghép đề công khai + đáp án thành dạng soạn được
function toEditable(t, key) {
  return {
    id: t?.id || null, title: t?.title || "", description: t?.description || "", time_limit: t?.time_limit || "",
    questions: (t?.questions || []).map(q => {
      const k = key[q.id] || {};
      if (q.type === "choice") return { id: q.id, type: "choice", prompt: q.prompt, multi: !!q.multi,
        options: (q.options || []).map(o => ({ id: o.id, text: o.text, correct: k.pts?.[o.id] != null, pts: k.pts?.[o.id] ?? 1 })) };
      if (q.type === "fill") return { id: q.id, type: "fill", prompt: q.prompt, blanks: (k.blanks || []).map(b => ({ accept: (b.accept || []).join("; "), pts: b.pts ?? 1 })) };
      return { id: q.id, type: "text", prompt: q.prompt, accept: (k.accept || []).join("; "), pts: k.pts ?? 1 };
    }),
  };
}
// tách lại: phần công khai (không có đáp án) + key; kèm danh sách lỗi
function split(ed) {
  const errs = [], questions = [], key = {};
  if (!ed.title.trim()) errs.push("Đặt tên cho bài kiểm tra.");
  ed.questions.forEach((q, i) => {
    const n = `Câu ${i + 1}`;
    if (!q.prompt.trim()) errs.push(`${n}: chưa có đề.`);
    if (q.type === "choice") {
      const opts = q.options.filter(o => o.text.trim()), right = opts.filter(o => o.correct);
      if (opts.length < 2) errs.push(`${n}: cần ít nhất 2 đáp án.`);
      if (!right.length) errs.push(`${n}: chưa đánh dấu đáp án đúng.`);
      if (!q.multi && right.length > 1) errs.push(`${n}: chỉ được một đáp án đúng (hoặc bật “Cho chọn nhiều”).`);
      const pts = Object.fromEntries(right.map(o => [o.id, num(o.pts)]));
      key[q.id] = { multi: !!q.multi, pts };
      questions.push({ id: q.id, type: "choice", prompt: q.prompt.trim(), multi: !!q.multi, options: opts.map(o => ({ id: o.id, text: o.text.trim() })), max: Object.values(pts).reduce((s, v) => s + v, 0) });
    } else if (q.type === "fill") {
      const nb = blanksIn(q.prompt);
      if (!nb) errs.push(`${n}: đề điền chỗ trống phải có ít nhất một “___”.`);
      const blanks = q.blanks.slice(0, nb).map(b => ({ accept: splitAccept(b.accept), pts: num(b.pts) }));
      blanks.forEach((b, j) => { if (!b.accept.length) errs.push(`${n}: chỗ trống ${j + 1} chưa có đáp án.`); });
      key[q.id] = { blanks };
      questions.push({ id: q.id, type: "fill", prompt: q.prompt.trim(), blanks: nb, max: blanks.reduce((s, b) => s + b.pts, 0) });
    } else {
      key[q.id] = { accept: splitAccept(q.accept), pts: num(q.pts) };
      questions.push({ id: q.id, type: "text", prompt: q.prompt.trim(), max: num(q.pts) });
    }
  });
  if (!ed.questions.length) errs.push("Thêm ít nhất một câu hỏi.");
  const tl = String(ed.time_limit).trim(); const time_limit = tl ? Math.round(num(tl)) : null;
  if (tl && (!time_limit || time_limit > 600)) errs.push("Thời gian làm bài phải từ 1 đến 600 phút (hoặc để trống).");
  return { errs, test: { id: ed.id, title: ed.title.trim(), description: ed.description.trim(), time_limit, questions }, key };
}

async function openEditor(t) {
  const c = ctx; c.mode = "edit";
  c.view.innerHTML = `<div class="kt-loading">Đang mở đề…</div>`;
  let key = {};
  try { if (t) key = await c.store.key(t.id); } catch (e) { c.view.innerHTML = errorCard("Chưa mở được đề", explain(e)); return; }
  if (ctx !== c) return;
  c.ed = toEditable(t, key); c.edDirty = false; c.edHasSubs = t ? (c.counts[t.id]?.done || 0) > 0 : false;
  setBar(`<button type="button" class="tbtn" id="kt-back">← Danh sách bài</button><span class="tnote" id="kt-dirty"></span>`,
    `<button type="button" class="btn sm" id="kt-save">Lưu đề</button>`);
  c.bar.querySelector("#kt-back").onclick = () => { if (c.edDirty && !confirm("Đề có thay đổi chưa lưu. Bỏ thay đổi và quay lại?")) return; showList(); };
  c.bar.querySelector("#kt-save").onclick = saveEditor;
  drawEditor();
}

function drawEditor(focusSel) {
  const c = ctx, ed = c.ed;
  const qHTML = (q, i) => {
    const head = `<div class="kt-eq-head"><span class="kt-qn">Câu ${i + 1}</span><span class="kt-type">${{ choice: "Chọn đáp án", fill: "Điền chỗ trống", text: "Tự luận" }[q.type]}</span>
      <span class="kt-eq-tools"><button type="button" class="tbtn" data-up="${i}" aria-label="Đưa câu ${i + 1} lên"${i ? "" : " disabled"}>↑</button><button type="button" class="tbtn" data-down="${i}" aria-label="Đưa câu ${i + 1} xuống"${i < ed.questions.length - 1 ? "" : " disabled"}>↓</button><button type="button" class="tbtn" data-rm="${i}">Xoá câu</button></span></div>`;
    const prompt = `<label class="kt-field"><span>${q.type === "fill" ? "Đề (gõ ___ ở mỗi chỗ trống)" : "Đề"}</span><textarea rows="2" data-f="prompt" data-i="${i}" placeholder="${q.type === "fill" ? "Ví dụ: わたしは まいにち ___ で がっこうへ いきます。" : "Nhập câu hỏi"}">${esc(q.prompt)}</textarea></label>`;
    let body = "";
    if (q.type === "choice") {
      body = `<label class="kt-check"><input type="checkbox" data-f="multi" data-i="${i}"${q.multi ? " checked" : ""}> Cho chọn nhiều đáp án</label>
        <div class="kt-eopts">${q.options.map((o, j) => `<div class="kt-eopt${o.correct ? " right" : ""}">
          <span class="kt-letter">${LETTERS[j]}</span>
          <input class="kt-in" data-f="otext" data-i="${i}" data-j="${j}" value="${esc(o.text)}" placeholder="Đáp án ${LETTERS[j]}" aria-label="Nội dung đáp án ${LETTERS[j]}">
          <label class="kt-check"><input type="${q.multi ? "checkbox" : "radio"}" name="ok-${q.id}" data-f="ocorrect" data-i="${i}" data-j="${j}"${o.correct ? " checked" : ""}> Đúng</label>
          ${o.correct ? `<label class="kt-pts"><input class="kt-in" type="number" min="0" step="0.5" data-f="opts" data-i="${i}" data-j="${j}" value="${esc(o.pts)}" aria-label="Điểm cho đáp án ${LETTERS[j]}"> đ</label>` : `<span class="kt-pts"></span>`}
          <button type="button" class="tbtn" data-orm="${i}:${j}" aria-label="Xoá đáp án ${LETTERS[j]}"${q.options.length > 2 ? "" : " disabled"}>✕</button></div>`).join("")}</div>
        ${q.options.length < MAX_OPTS ? `<button type="button" class="tbtn" data-oadd="${i}">+ Thêm đáp án</button>` : `<span class="kt-note">Tối đa ${MAX_OPTS} đáp án.</span>`}
        <p class="kt-note">${q.multi ? "Học sinh được cộng điểm cho mỗi đáp án đúng đã chọn; chọn sai không bị trừ." : "Chọn đúng đáp án thì được điểm ghi bên cạnh."}</p>`;
    } else if (q.type === "fill") {
      const nb = blanksIn(q.prompt);
      while (q.blanks.length < nb) q.blanks.push({ accept: "", pts: 1 });
      body = nb ? `<div class="kt-eblanks">${q.blanks.slice(0, nb).map((b, j) => `<div class="kt-eblank"><span class="kt-qn">Chỗ trống ${j + 1}</span>
          <input class="kt-in" data-f="baccept" data-i="${i}" data-j="${j}" value="${esc(b.accept)}" placeholder="Đáp án đúng; nhiều đáp án ngăn bằng dấu ;" aria-label="Đáp án chỗ trống ${j + 1}">
          <label class="kt-pts"><input class="kt-in" type="number" min="0" step="0.5" data-f="bpts" data-i="${i}" data-j="${j}" value="${esc(b.pts)}" aria-label="Điểm chỗ trống ${j + 1}"> đ</label></div>`).join("")}</div>
          <p class="kt-note">So khớp không phân biệt khoảng trắng, dấu câu, chữ hoa/thường. Ví dụ “がっこう; 学校” chấp nhận cả hai cách viết.</p>`
        : `<p class="kt-note">Gõ ___ (ba dấu gạch dưới) vào đề ở chỗ học sinh cần điền.</p>`;
    } else {
      body = `<div class="kt-eblank"><span class="kt-qn">Đáp án mẫu</span>
          <input class="kt-in" data-f="accept" data-i="${i}" value="${esc(q.accept)}" placeholder="Để trống = giáo viên chấm tay; nhiều đáp án ngăn bằng dấu ;" aria-label="Đáp án chấp nhận">
          <label class="kt-pts"><input class="kt-in" type="number" min="0" step="0.5" data-f="pts" data-i="${i}" value="${esc(q.pts)}" aria-label="Điểm câu ${i + 1}"> đ</label></div>
        <p class="kt-note">Trả lời trùng đáp án mẫu thì máy cho đủ điểm. Câu không khớp hoặc không có đáp án mẫu: bạn xem và sửa điểm trong phần Kết quả.</p>`;
    }
    return `<section class="lesson kt-eq" data-qi="${i}">${head}${prompt}${body}</section>`;
  };
  const total = split(ed).test.questions.reduce((s, q) => s + q.max, 0);
  c.view.innerHTML = `<div class="kt-editor">
    <section class="lesson"><h3>${ed.id ? "Sửa bài kiểm tra" : "Bài kiểm tra mới"}</h3>
      ${c.edHasSubs ? `<p class="kt-warn">Bài này đã có học sinh nộp. Đổi đáp án chỉ áp dụng cho các bài nộp sau; bài đã nộp giữ điểm cũ (bạn có thể sửa tay trong phần Kết quả).</p>` : ""}
      <label class="kt-field"><span>Tên bài</span><input class="kt-in" data-f="title" value="${esc(ed.title)}" placeholder="Ví dụ: Kiểm tra bài 1–5" maxlength="120"></label>
      <label class="kt-field"><span>Mô tả cho học sinh (không bắt buộc)</span><textarea rows="2" data-f="description" placeholder="Phạm vi, lưu ý khi làm bài…">${esc(ed.description)}</textarea></label>
      <label class="kt-field kt-short"><span>Thời gian (phút)</span><input class="kt-in" type="number" min="1" max="600" step="1" data-f="time_limit" value="${esc(ed.time_limit)}" placeholder="Không giới hạn"></label>
      <p class="kt-meta">${ed.questions.length} câu · tổng <b>${fmtPts(total)}</b> điểm</p>
    </section>
    ${ed.questions.map(qHTML).join("")}
    <div class="kt-add"><span>Thêm câu:</span>
      <button type="button" class="btn sm ghost" data-add="choice">+ Chọn đáp án</button>
      <button type="button" class="btn sm ghost" data-add="fill">+ Điền chỗ trống</button>
      <button type="button" class="btn sm ghost" data-add="text">+ Tự luận</button></div>
    <p class="kt-err" id="kt-err" role="alert"></p>
    <div class="actions"><button type="button" class="btn" id="kt-save2">Lưu đề</button></div>
  </div>`;
  const v = c.view.querySelector(".kt-editor"), dirty = () => { c.edDirty = true; const d = c.bar.querySelector("#kt-dirty"); if (d) d.textContent = "Chưa lưu"; };
  v.querySelector("#kt-save2").onclick = saveEditor;
  // gõ chữ: cập nhật dữ liệu, không vẽ lại (giữ con trỏ); đổi cấu trúc: vẽ lại
  v.addEventListener("input", e => {
    const el = e.target, f = el.dataset.f; if (!f) return;
    const i = +el.dataset.i, j = +el.dataset.j, q = ed.questions[i];
    if (f in { title: 1, description: 1, time_limit: 1 }) ed[f] = el.value;
    else if (f === "prompt") { const before = blanksIn(q.prompt); q.prompt = el.value; if (q.type === "fill" && blanksIn(q.prompt) !== before) { dirty(); return redraw(el); } }
    else if (f === "otext") q.options[j].text = el.value;
    else if (f === "opts") q.options[j].pts = el.value;
    else if (f === "baccept") q.blanks[j].accept = el.value;
    else if (f === "bpts") q.blanks[j].pts = el.value;
    else if (f === "accept") q.accept = el.value;
    else if (f === "pts") q.pts = el.value;
    dirty();
  });
  v.addEventListener("change", e => {
    const el = e.target, f = el.dataset.f; if (!f) return;
    const i = +el.dataset.i, j = +el.dataset.j, q = ed.questions[i];
    if (f === "multi") { q.multi = el.checked; if (!q.multi) { let seen = false; q.options.forEach(o => { if (o.correct) { if (seen) o.correct = false; seen = true; } }); } }
    else if (f === "ocorrect") { if (q.multi) q.options[j].correct = el.checked; else q.options.forEach((o, k) => o.correct = k === j); }
    else if (["opts", "bpts", "pts", "time_limit"].includes(f)) { dirty(); return redraw(el); }
    else return;
    dirty(); redraw(el);
  });
  v.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const d = b.dataset, qs = ed.questions;
    if (d.add) { qs.push(newQ(d.add)); dirty(); drawEditor(`[data-qi="${qs.length - 1}"] textarea`); return; }
    if (d.rm != null) { qs.splice(+d.rm, 1); }
    else if (d.up != null) { const i = +d.up; [qs[i - 1], qs[i]] = [qs[i], qs[i - 1]]; }
    else if (d.down != null) { const i = +d.down; [qs[i + 1], qs[i]] = [qs[i], qs[i + 1]]; }
    else if (d.oadd != null) { const q = qs[+d.oadd]; if (q.options.length < MAX_OPTS) q.options.push({ id: sid(), text: "", correct: false, pts: 1 }); dirty(); return drawEditor(`[data-f="otext"][data-i="${d.oadd}"][data-j="${q.options.length - 1}"]`); }
    else if (d.orm) { const [i, j] = d.orm.split(":").map(Number); if (qs[i].options.length > 2) qs[i].options.splice(j, 1); }
    else return;
    dirty(); redraw();
  });
  if (focusSel) { const el = v.querySelector(focusSel); if (el) { el.focus(); el.scrollIntoView({ block: "center", behavior: "smooth" }); } }
}
// vẽ lại trình soạn nhưng giữ vị trí cuộn và ô đang gõ
function redraw(active) {
  const sel = active?.dataset?.f ? `[data-f="${active.dataset.f}"]${active.dataset.i != null ? `[data-i="${active.dataset.i}"]` : ""}${active.dataset.j != null ? `[data-j="${active.dataset.j}"]` : ""}` : null;
  const pos = active && "selectionStart" in active ? active.selectionStart : null, y = scrollY;
  drawEditor(); scrollTo(0, y);   // vẽ lại toàn bộ: listener cũ đi theo phần tử cũ
  if (sel) { const el = ctx.view.querySelector(sel); if (el) { el.focus({ preventScroll: true }); if (pos != null && el.setSelectionRange && el.type !== "number") try { el.setSelectionRange(pos, pos); } catch (e) {} } }
}

async function saveEditor() {
  const c = ctx, { errs, test, key } = split(c.ed), err = c.view.querySelector("#kt-err");
  if (errs.length) { err.innerHTML = "Chưa lưu được:<br>" + errs.slice(0, 8).map(esc).join("<br>"); err.scrollIntoView({ block: "center", behavior: "smooth" }); toast("Đề còn " + errs.length + " chỗ cần sửa."); return; }
  err.textContent = "";
  const btns = [c.bar.querySelector("#kt-save"), c.view.querySelector("#kt-save2")];
  btns.forEach(b => { if (b) { b.disabled = true; b.textContent = "Đang lưu…"; } });
  try {
    const saved = await c.store.saveTest(test, key);
    c.ed.id = saved.id; c.edDirty = false;
    const d = c.bar.querySelector("#kt-dirty"); if (d) d.textContent = "Đã lưu";
    toast(saved.is_open ? "Đã lưu đề. Bài đang mở nên học sinh thấy ngay bản mới." : "Đã lưu đề. Bấm “Mở bài” ở danh sách khi muốn học sinh làm.");
  } catch (e) { err.innerHTML = "Chưa lưu được: " + explain(e); }
  btns.forEach(b => { if (b) { b.disabled = false; b.textContent = "Lưu đề"; } });
}

// ---------- giáo viên: kết quả ----------
async function showResults(t) {
  const c = ctx; c.mode = "results";
  setBar(`<button type="button" class="tbtn" id="kt-back">← Danh sách bài</button><span class="tnote">${esc(t.title)}</span>`,
    `<button type="button" class="tbtn" id="kt-csv">Tải bảng điểm (CSV)</button><button type="button" class="tbtn" id="kt-reload">Tải lại</button>`);
  c.bar.querySelector("#kt-back").onclick = showList;
  c.bar.querySelector("#kt-reload").onclick = () => showResults(t);
  c.view.innerHTML = `<div class="kt-loading">Đang tải bài làm…</div>`;
  let subs, key;
  try { [subs, key] = await Promise.all([c.store.submissions(t.id), c.store.key(t.id)]); }
  catch (e) { if (ctx === c) c.view.innerHTML = errorCard("Chưa tải được kết quả", explain(e)); return; }
  if (ctx !== c) return;
  c.subs = subs; c.key = key;
  const done = subs.filter(s => s.submitted_at), doing = subs.filter(s => !s.submitted_at);
  const pend = s => Object.entries(s.result?.detail || {}).some(([q, d]) => d.pending && (s.adjust || {})[q] == null);
  const avg = done.length ? done.reduce((a, s) => a + (+s.final_score || 0), 0) / done.length : 0;
  const maxPts = (t.questions || []).reduce((a, q) => a + (+q.max || 0), 0);
  c.bar.querySelector("#kt-csv").onclick = () => {
    const rows = [["Họ tên", "Điểm", "Tổng điểm", "Nộp lúc", "Trễ giờ", "Chờ chấm"]].concat(done.map(s => [s.student_name, fmtPts(s.final_score), fmtPts(s.max_score), new Date(s.submitted_at).toLocaleString("vi-VN"), s.late ? "có" : "", pend(s) ? "có" : ""]));
    const csv = "﻿" + rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `diem-${(t.title || "bai-kiem-tra").replace(/[^\p{L}\p{N}]+/gu, "-")}.csv` });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  c.view.innerHTML = `<section class="lesson">
      <h3>${esc(t.title)} <span class="kt-pill ${t.is_open ? "on" : ""}">${t.is_open ? "Đang mở" : "Đã đóng"}</span></h3>
      <div class="kt-stats"><div><small>Đã nộp</small><b>${done.length}</b></div><div><small>Đang làm</small><b>${doing.length}</b></div>
        <div><small>Điểm trung bình</small><b>${done.length ? `${fmtPts(avg)}/${fmtPts(maxPts)}` : "—"}</b></div><div><small>Chờ chấm tay</small><b>${done.filter(pend).length}</b></div></div>
      ${done.length ? `<div class="scroll"><table class="kt-table"><thead><tr><th>Họ tên</th><th>Điểm</th><th>Nộp lúc</th><th>Ghi chú</th><th></th></tr></thead>
        <tbody>${done.map(s => `<tr><th scope="row">${esc(s.student_name)}</th><td><b>${fmtPts(s.final_score)}</b>/${fmtPts(s.max_score)}</td><td>${fmtDT(s.submitted_at)}</td>
          <td>${[s.late ? `<span class="kt-tag bad">Trễ giờ</span>` : "", pend(s) ? `<span class="kt-tag">Chờ chấm</span>` : "", Object.keys(s.adjust || {}).length ? `<span class="kt-tag ok">Đã sửa điểm</span>` : ""].join(" ")}</td>
          <td><button type="button" class="btn sm ghost" data-sub="${s.id}">Xem & chấm</button></td></tr>`).join("")}</tbody></table></div>`
        : `<p class="foot">Chưa có bài nộp.</p>`}
      ${doing.length ? `<p class="kt-meta">Đang làm: ${doing.map(s => esc(s.student_name)).join(", ")}</p>` : ""}
    </section><div id="kt-sub"></div>`;
  c.view.querySelectorAll("[data-sub]").forEach(b => b.onclick = () => showSubmission(t, c.subs.find(s => s.id === b.dataset.sub)));
}

function showSubmission(t, s) {
  const c = ctx, box = c.view.querySelector("#kt-sub"), qs = t.questions || [], det = s.result?.detail || {}, adj = { ...(s.adjust || {}) };
  box.innerHTML = `<section class="lesson kt-subd"><h3>Bài của ${esc(s.student_name)} <span class="kt-meta">· nộp ${fmtDT(s.submitted_at)}${s.late ? " · trễ giờ" : ""}</span></h3>
    ${qs.map((q, i) => {
      const d = det[q.id] || { earned: 0, max: q.max, pending: false }, val = adj[q.id] != null ? adj[q.id] : d.earned;
      return `<div class="kt-rq ${d.pending && adj[q.id] == null ? "pending" : ""}">
        <div class="kt-rq-head"><span class="kt-qn">Câu ${i + 1}</span><span class="kt-meta">Máy chấm: ${d.pending ? "chờ chấm" : `${fmtPts(d.earned)}/${fmtPts(d.max)}`}</span>
          <label class="kt-pts">Điểm <input class="kt-in" type="number" min="0" max="${d.max}" step="0.25" data-adj="${q.id}" value="${val}" aria-label="Điểm câu ${i + 1}"> / ${fmtPts(d.max)}</label></div>
        <div class="kt-prompt">${esc(q.prompt).replace(BLANK, "<u>　　　</u>")}</div>
        <div class="kt-cmp"><div><small>Học sinh trả lời</small><div>${givenText(q, (s.answers || {})[q.id])}</div></div><div><small>Đáp án</small><div>${keyText(q, c.key[q.id])}</div></div></div></div>`;
    }).join("")}
    <p class="kt-err" id="kt-serr" role="alert"></p>
    <div class="actions"><button type="button" class="btn ghost kt-danger-q" id="kt-sdel">Xoá bài làm này</button><button type="button" class="btn" id="kt-ssave">Lưu điểm</button></div></section>`;
  box.scrollIntoView({ block: "start", behavior: "smooth" });
  box.querySelector("#kt-ssave").onclick = async () => {
    const newAdj = {}; let total = 0;
    for (const q of qs) {
      const d = det[q.id] || { earned: 0, max: q.max }, inp = box.querySelector(`[data-adj="${q.id}"]`);
      const v = Math.min(num(inp.value), +d.max || 0);
      if (v !== d.earned || d.pending) newAdj[q.id] = v;
      total += v;
    }
    try { await c.store.updateSubmission(s.id, { adjust: newAdj, final_score: total }); toast(`Đã lưu: ${s.student_name} được ${fmtPts(total)} điểm.`); showResults(t); }
    catch (e) { box.querySelector("#kt-serr").innerHTML = "Chưa lưu được: " + explain(e); }
  };
  const del = box.querySelector("#kt-sdel");
  del.onclick = async () => {
    if (!del.dataset.sure) { del.dataset.sure = "1"; del.textContent = "Bấm lần nữa để xoá vĩnh viễn"; del.classList.add("kt-danger"); return; }
    try { await c.store.deleteSubmission(s.id); toast("Đã xoá bài làm."); showResults(t); } catch (e) { box.querySelector("#kt-serr").innerHTML = "Chưa xoá được: " + explain(e); }
  };
}

// ---------- đăng nhập giáo viên ----------
function openLogin() {
  const c = ctx, wrap = document.createElement("div");
  wrap.className = "kt-modal";
  wrap.innerHTML = `<form class="card kt-login" novalidate>
      <h2>Đăng nhập giáo viên</h2>
      <label class="kt-field"><span>Tên đăng nhập</span><input class="kt-in" id="kt-user" autocomplete="username" value="${esc(TEACHER_USERNAME)}"></label>
      <label class="kt-field"><span>Mật khẩu</span><input class="kt-in" id="kt-pass" type="password" autocomplete="current-password"></label>
      <p class="kt-err" id="kt-lerr" role="alert"></p>
      <div class="actions"><button type="button" class="btn ghost" id="kt-cancel">Huỷ</button><button type="submit" class="btn" id="kt-lgo">Đăng nhập</button></div>
    </form>`;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.querySelector("#kt-cancel").onclick = close;
  wrap.onclick = e => { if (e.target === wrap) close(); };
  wrap.onkeydown = e => { if (e.key === "Escape") close(); };
  wrap.querySelector("#kt-pass").focus();
  wrap.querySelector("form").onsubmit = async e => {
    e.preventDefault();
    const u = wrap.querySelector("#kt-user").value, p = wrap.querySelector("#kt-pass").value, err = wrap.querySelector("#kt-lerr"), go = wrap.querySelector("#kt-lgo");
    if (!u.trim() || (!p && !c.store.demo)) { err.textContent = "Nhập tên đăng nhập và mật khẩu."; return; }
    go.disabled = true; go.textContent = "Đang đăng nhập…"; err.textContent = "";
    try {
      await c.store.signIn(u, p);
      c.teacher = await c.store.isTeacher();
      if (!c.teacher) { await c.store.signOut(); throw new Error("Tài khoản này không có quyền soạn bài kiểm tra."); }
      close(); toast("Đã đăng nhập giáo viên."); showList();
    } catch (ex) { err.textContent = ex.message || "Không đăng nhập được."; go.disabled = false; go.textContent = "Đăng nhập"; }
  };
}

// ---------- CSS (dùng token màu của trang chính) ----------
function injectStyle() {
  if (document.getElementById("kt-style")) return;
  const st = document.createElement("style"); st.id = "kt-style";
  st.textContent = `
.kt-loading { padding: 40px 0; text-align: center; color: var(--muted); }
.kt-page { display: flex; flex-direction: column; gap: 16px; }
.kt-page > .kt-demo { margin-bottom: 0; }
.kt-q, .kt-card, .kt-rq, .kt-in, .kt-text, .kt-blank, .kt-field input, .kt-field textarea, .kt-opt, .kt-done-btn, .kt-cmp > div { box-sizing: border-box; }
.kt-q > *, .kt-rq > * { min-width: 0; max-width: 100%; }
.kt-demo { background: var(--accent-soft); border-radius: 8px; padding: 10px 14px; font-size: 0.9rem; margin-bottom: 14px; }
.kt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 14px; }
.kt-card { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 18px 20px; display: flex; flex-direction: column; gap: 8px; box-shadow: var(--shadow); }
.kt-card h3 { margin: 0; font-size: 1.1rem; }
.kt-card-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.kt-desc { margin: 0; color: var(--muted); white-space: pre-wrap; }
.kt-meta { margin: 0; color: var(--muted); font-size: 0.875rem; font-weight: 400; }
.kt-pill { display: inline-flex; align-items: center; padding: 2px 10px; border-radius: 999px; font-size: 0.8125rem; font-weight: 600; background: var(--line); color: var(--muted); }
.kt-pill.on { background: var(--ok-soft); color: var(--ok); }
.kt-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.kt-danger, .btn.kt-danger { background: var(--bad) !important; border-color: var(--bad) !important; color: #fff !important; }
.kt-danger-q:hover { color: var(--bad); border-color: var(--bad); }
.kt-empty h2 { margin: 0; }
.kt-done-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.kt-done-btn { width: 100%; font: inherit; text-align: left; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; padding: 10px 14px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--bg); color: var(--fg); cursor: pointer; }
.kt-done-btn:hover { border-color: var(--accent); }
.kt-done-btn span { color: var(--muted); font-size: 0.875rem; }
.kt-done-btn .kt-done-score { grid-row: 1 / span 2; grid-column: 2; align-self: center; font-weight: 700; color: var(--accent); font-size: 1.05rem; }
.kt-start { max-width: 560px; }
.kt-start h2 { margin: 0; }
.kt-facts { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px 18px; color: var(--muted); }
.kt-facts b { color: var(--fg); }
.kt-field { display: flex; flex-direction: column; gap: 6px; font-size: 0.875rem; color: var(--muted); }
.kt-field input, .kt-field textarea, .kt-in, .kt-text { font: inherit; font-size: 1rem; color: var(--fg); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 9px 12px; min-width: 0; }
.kt-field textarea, .kt-text { resize: vertical; line-height: 1.5; }
.kt-field input:focus-visible, .kt-field textarea:focus-visible, .kt-in:focus-visible, .kt-text:focus-visible, .kt-blank:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.kt-field input[aria-invalid="true"] { border-color: var(--bad); }
.kt-short { max-width: 220px; }
.kt-err { margin: 0; min-height: 1.2em; color: var(--bad); font-size: 0.9rem; line-height: 1.5; }
.kt-warn { margin: 0; padding: 8px 12px; border-radius: 8px; background: var(--bad-soft); color: var(--fg); font-size: 0.9rem; }
.kt-note { margin: 0; color: var(--muted); font-size: 0.85rem; }
.kt-take { display: flex; flex-direction: column; gap: 14px; }
.kt-q { margin: 0; background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 16px 20px 18px; display: flex; flex-direction: column; gap: 12px; min-width: 0; box-shadow: var(--shadow); }
.kt-q legend { float: left; width: 100%; padding: 0; display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.kt-q legend + * { clear: both; }
.kt-qn { font-weight: 700; color: var(--shu); font-size: 0.9rem; }
.kt-qp { font-size: 0.85rem; color: var(--muted); }
.kt-hint { font-size: 0.85rem; color: var(--muted); margin-left: auto; }
.kt-prompt { font-family: var(--font-ui); font-size: 1.1rem; line-height: 1.8; white-space: pre-wrap; word-break: break-word; }
.kt-opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 8px; }
.kt-opt { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); cursor: pointer; min-height: 48px; }
.kt-opt:hover { border-color: var(--accent); }
.kt-opt:has(input:checked) { border-color: var(--accent); background: var(--accent-soft); }
.kt-opt input { width: 18px; height: 18px; accent-color: var(--accent); flex: none; }
.kt-letter { flex: none; display: inline-grid; place-items: center; width: 26px; height: 26px; border-radius: 6px; border: 1px solid var(--line); font-weight: 700; font-size: 0.85rem; background: var(--surface); }
.kt-otext { font-family: var(--font-ui); font-size: 1.02rem; }
.kt-blank { font: inherit; font-family: var(--font-ui); width: 8em; max-width: 100%; margin: 0 4px; padding: 2px 8px; border: 0; border-bottom: 2px solid var(--accent); border-radius: 4px 4px 0 0; background: var(--accent-soft); color: var(--fg); text-align: center; }
.kt-text { width: 100%; font-family: var(--font-ui); }
.kt-submit { flex-direction: row; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; }
.kt-submit .foot, .kt-submit .kt-err { margin: 0; }
.kt-timer { font-variant-numeric: tabular-nums; font-weight: 700; padding: 6px 12px; border-radius: 8px; background: var(--accent-soft); color: var(--accent); }
.kt-timer.warn { background: var(--bad-soft); color: var(--bad); }
.kt-result { margin-bottom: 14px; min-height: 132px; }
.kt-result .meta { padding-right: 110px; flex-wrap: wrap; }
.kt-result .hanko { top: 22px; }
.kt-review { display: flex; flex-direction: column; gap: 10px; }
.kt-rq { background: var(--surface); border: 1px solid var(--line); border-left: 4px solid var(--line); border-radius: 10px; padding: 14px 18px; display: flex; flex-direction: column; gap: 8px; }
.kt-rq.right { border-left-color: var(--ok); }
.kt-rq.part { border-left-color: var(--flame); }
.kt-rq.wrong { border-left-color: var(--bad); }
.kt-rq.pending { border-left-color: var(--accent); }
.kt-rq-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.kt-rq-head .kt-pts { margin-left: auto; }
.kt-score { margin-left: auto; font-weight: 700; }
.kt-rq.right .kt-score { color: var(--ok); } .kt-rq.wrong .kt-score { color: var(--bad); } .kt-rq.pending .kt-score { color: var(--accent); }
.kt-cmp { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.kt-cmp > div { background: var(--bg); border-radius: 8px; padding: 8px 12px; font-family: var(--font-ui); line-height: 1.6; }
.kt-cmp small { display: block; font-family: var(--font-ui); color: var(--muted); font-size: 0.8125rem; margin-bottom: 2px; }
@media (max-width: 560px) { .kt-cmp { grid-template-columns: 1fr; } }
.kt-editor { display: flex; flex-direction: column; gap: 14px; }
.kt-eq { gap: 12px; }
.kt-eq-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.kt-type { font-size: 0.85rem; color: var(--muted); }
.kt-eq-tools { margin-left: auto; display: flex; gap: 6px; }
.kt-check { display: inline-flex; align-items: center; gap: 6px; font-size: 0.9rem; cursor: pointer; white-space: nowrap; }
.kt-check input { width: 18px; height: 18px; accent-color: var(--accent); }
.kt-eopts, .kt-eblanks { display: flex; flex-direction: column; gap: 8px; }
.kt-eopt { display: grid; grid-template-columns: auto minmax(0, 1fr) auto 92px auto; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 8px; border: 1px solid transparent; }
.kt-eopt.right { background: var(--ok-soft); border-color: var(--ok); }
.kt-eblank { display: grid; grid-template-columns: auto minmax(0, 1fr) 92px; align-items: center; gap: 10px; }
.kt-pts { display: inline-flex; align-items: center; gap: 6px; font-size: 0.9rem; color: var(--muted); }
.kt-pts .kt-in { width: 70px; padding: 6px 8px; text-align: right; }
.kt-add { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: var(--muted); }
@media (max-width: 640px) {
  .kt-eopt { grid-template-columns: auto minmax(0, 1fr) auto; }
  .kt-eopt .kt-pts { grid-column: 2; }
  .kt-eblank { grid-template-columns: 1fr; }
}
.kt-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
.kt-stats div { background: var(--bg); border-radius: 8px; padding: 10px 14px; }
.kt-stats small { display: block; color: var(--muted); font-size: 0.8125rem; }
.kt-stats b { font-size: 1.25rem; font-variant-numeric: tabular-nums; }
.kt-table { width: 100%; border-collapse: collapse; font-size: 0.95rem; }
.kt-table th, .kt-table td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: middle; }
.kt-table thead th { color: var(--muted); font-size: 0.8125rem; font-weight: 600; }
.kt-tag { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 0.8125rem; background: var(--accent-soft); color: var(--accent); }
.kt-tag.bad { background: var(--bad-soft); color: var(--bad); } .kt-tag.ok { background: var(--ok-soft); color: var(--ok); }
.kt-subd { margin-top: 14px; }
.kt-modal { position: fixed; inset: 0; z-index: 30; background: rgba(10, 14, 25, 0.45); display: flex; align-items: center; justify-content: center; padding: 16px; }
.kt-login { width: min(400px, 100%); }
.kt-login h2 { margin: 0; }
@media (pointer: coarse) { .kt-in, .kt-blank, .kt-field input { min-height: 44px; } }
`;
  document.head.appendChild(st);
}
