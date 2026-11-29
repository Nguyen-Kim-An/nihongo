// Ghi chú buổi học — tab "Ghi chú buổi học".
// Chỉ chạy trên bản web (Vercel); trang chính tải file này khi mở tab bằng import("./notes.js").
// Không có cấu hình Supabase thì chạy CHẾ ĐỘ THỬ (lưu trên trình duyệt này).
import { SUPABASE_URL, SUPABASE_ANON_KEY, TEACHER_USERNAME, TEACHER_EMAIL_DOMAIN } from "./notes-config.js";

// Thư viện (TipTap 2.27.3 + supabase-js 2.119.0) được đóng gói sẵn vào vendor/notes-libs.js — xem vendor/README.md.
const libsP = () => import("./vendor/notes-libs.js");
const TEACHER_EMAIL = `${TEACHER_USERNAME}@${TEACHER_EMAIL_DOMAIN}`;
// ?demo=1 trên địa chỉ trang: ép chạy chế độ thử (lưu trên trình duyệt), không đụng dữ liệu thật
const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY || new URLSearchParams(location.search).has("demo");
const WEEKDAY = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const TEXT_COLORS = [["", "Màu chữ mặc định"], ["#D33F3F", "Đỏ"], ["#D9822B", "Cam"], ["#2E9B5F", "Xanh lá"], ["#2F6FD6", "Xanh dương"], ["#8A4FD1", "Tím"]];
const MARKS = [["", "Không tô nền"], ["rgba(255, 210, 0, 0.45)", "Tô vàng"], ["rgba(70, 200, 120, 0.35)", "Tô xanh lá"], ["rgba(255, 120, 170, 0.35)", "Tô hồng"], ["rgba(80, 150, 255, 0.35)", "Tô xanh dương"]];

// ---------- tiện ích ----------
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseDay = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const fmtDate = k => { const d = parseDay(k); return `${WEEKDAY[d.getDay()]}, ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; };
const fmtShort = k => { const d = parseDay(k); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; };
const fmtTime = d => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const isEmptyDoc = c => !c || !c.type;

// Nén ảnh trên trình duyệt: cạnh dài tối đa 1600px, WebP 80% (trình duyệt không hỗ trợ thì JPEG 82%).
async function compressImage(file) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  let blob = await new Promise(r => c.toBlob(r, "image/webp", 0.8)), ext = "webp";
  if (!blob || blob.type !== "image/webp") { blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.82)); ext = "jpg"; }
  return { blob, ext, w: c.width, h: c.height };
}

// ---------- kho dữ liệu: Supabase hoặc chế độ thử ----------
async function supabaseStore() {
  const { createClient } = await libsP();
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  return {
    demo: false,
    async isTeacher() { const { data } = await sb.auth.getSession(); return (data.session?.user?.email || "") === TEACHER_EMAIL; },
    async signIn(username, password) {
      const { error } = await sb.auth.signInWithPassword({ email: `${username.trim().toLowerCase()}@${TEACHER_EMAIL_DOMAIN}`, password });
      if (error) throw new Error("Sai tên đăng nhập hoặc mật khẩu.");
    },
    async signOut() { await sb.auth.signOut(); },
    async sessions() {
      return ok(await sb.from("sessions").select("id,date,title,created_at,notes(id,position,title,content_text,updated_at)").order("date").order("created_at"));
    },
    async addSession(date) { return ok(await sb.from("sessions").insert({ date }).select().single()); },
    async updateSession(id, patch) { ok(await sb.from("sessions").update(patch).eq("id", id)); },
    async deleteSession(id) { ok(await sb.from("sessions").delete().eq("id", id)); },
    async note(id) { return ok(await sb.from("notes").select("*").eq("id", id).single()); },
    async addNote(session_id, position) { return ok(await sb.from("notes").insert({ session_id, position, title: "" }).select("id,position,title,content_text,updated_at").single()); },
    async updateNote(id, patch) { ok(await sb.from("notes").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id)); },
    async deleteNote(id) { ok(await sb.from("notes").delete().eq("id", id)); },
    async exportAll() { return ok(await sb.from("sessions").select("*,notes(*)").order("date").order("created_at")); },
    // liệt kê mọi ảnh trong kho (ảnh nằm trong thư mục theo ngày: 2026-11-29/<id>.webp)
    async listImages() {
      const b = sb.storage.from("note-images"), out = [];
      const add = (path, f) => out.push({ path, size: f.metadata?.size || 0, created: f.created_at });
      for (const f of ok(await b.list("", { limit: 1000 }))) {
        if (f.id) { add(f.name, f); continue; }                      // tệp ở gốc
        for (const x of ok(await b.list(f.name, { limit: 1000 }))) if (x.id) add(`${f.name}/${x.name}`, x);
      }
      return out;
    },
    async removeImages(paths) { for (let i = 0; i < paths.length; i += 100) ok(await sb.storage.from("note-images").remove(paths.slice(i, i + 100))); },
    async uploadImage(blob, ext) {
      const path = `${dayKey()}/${uid()}.${ext}`;
      const { error } = await sb.storage.from("note-images").upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false });
      if (error) throw error;
      return sb.storage.from("note-images").getPublicUrl(path).data.publicUrl;
    },
    subscribe(cb) {
      const ch = sb.channel("ghi-chu-buoi-hoc")
        .on("postgres_changes", { event: "*", schema: "public", table: "notes" }, p => cb("notes", p))
        .on("postgres_changes", { event: "*", schema: "public", table: "sessions" }, p => cb("sessions", p))
        .subscribe();
      return () => sb.removeChannel(ch);
    },
  };
}

function demoStore() {
  const KEY = "minna36-notes-demo", ROLE = "minna36-notes-demo-role";
  const db = () => lsGet(KEY, { sessions: [], notes: [] });
  const put = d => { if (!lsSet(KEY, d)) throw new Error("Bộ nhớ trình duyệt đã đầy (ảnh ở chế độ thử chiếm nhiều chỗ)."); };
  const now = () => new Date().toISOString();
  return {
    demo: true,
    async isTeacher() { try { return sessionStorage.getItem(ROLE) === "teacher"; } catch (e) { return false; } },
    async signIn(username) {
      if (username.trim().toLowerCase() !== TEACHER_USERNAME) throw new Error("Sai tên đăng nhập hoặc mật khẩu.");
      try { sessionStorage.setItem(ROLE, "teacher"); } catch (e) {}
    },
    async signOut() { try { sessionStorage.removeItem(ROLE); } catch (e) {} },
    async sessions() {
      const d = db();
      return d.sessions.slice().sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
        .map(s => ({ ...s, notes: d.notes.filter(n => n.session_id === s.id).map(({ content, ...n }) => n) }));
    },
    async addSession(date) { const d = db(), s = { id: uid(), date, title: "", created_at: now() }; d.sessions.push(s); put(d); return s; },
    async updateSession(id, patch) { const d = db(); Object.assign(d.sessions.find(s => s.id === id) || {}, patch); put(d); },
    async deleteSession(id) { const d = db(); d.sessions = d.sessions.filter(s => s.id !== id); d.notes = d.notes.filter(n => n.session_id !== id); put(d); },
    async note(id) { const n = db().notes.find(x => x.id === id); if (!n) throw new Error("Không tìm thấy bài."); return n; },
    async addNote(session_id, position) { const d = db(), n = { id: uid(), session_id, position, title: "", content: {}, content_text: "", updated_at: now() }; d.notes.push(n); put(d); const { content, ...rest } = n; return rest; },
    async updateNote(id, patch) { const d = db(); Object.assign(d.notes.find(n => n.id === id) || {}, patch, { updated_at: now() }); put(d); },
    async deleteNote(id) { const d = db(); d.notes = d.notes.filter(n => n.id !== id); put(d); },
    async exportAll() { const d = db(); return d.sessions.map(s => ({ ...s, notes: d.notes.filter(n => n.session_id === s.id) })); },
    async listImages() { return []; },            // chế độ thử: ảnh nằm ngay trong nội dung bài, xoá bài là mất theo
    async removeImages() {},
    async uploadImage(blob) { return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); }); },
    subscribe() { return () => {}; },
  };
}

// ---------- giao diện ----------
let ctx = null;   // trạng thái của lần mở tab hiện tại

export async function mount(view, bar, helpers) {
  unmount();
  const c = ctx = { view, bar, h: helpers || {}, store: null, libs: null, teacher: false, sessions: [], curS: null, curN: null,
    editor: null, dirty: false, timer: null, titleTimer: null, retry: null, unsub: null, reloadT: null, save: "idle", savedAt: null, query: "", confirm: null };
  injectStyle();
  view.innerHTML = `<div class="nb-loading">Đang tải ghi chú…</div>`;
  try {
    [c.store, c.libs] = await Promise.all([DEMO ? demoStore() : supabaseStore(), loadLibs()]);
  } catch (e) {
    if (ctx !== c) return;
    view.innerHTML = `<div class="card"><h2>Chưa tải được trình soạn ghi chú</h2><p class="foot">Kiểm tra kết nối mạng rồi mở lại tab. Chi tiết: ${esc(e.message || e)}</p></div>`;
    return;
  }
  if (ctx !== c) return;
  c.teacher = await c.store.isTeacher();
  await reload(true);
  c.unsub = c.store.subscribe(onRemoteChange);
  c.onOnline = () => { if (c.dirty) flush(); };
  addEventListener("online", c.onOnline);
  c.onLeave = () => { if (c.dirty) flush(); };
  addEventListener("pagehide", c.onLeave);
}

export function unmount() {
  const c = ctx; if (!c) return;
  if (c.dirty) flush();
  clearTimeout(c.timer); clearTimeout(c.titleTimer); clearTimeout(c.retry); clearTimeout(c.reloadT); clearTimeout(c.cleanT);
  if (c.unsub) c.unsub();
  if (c.editor) c.editor.destroy();
  removeEventListener("online", c.onOnline); removeEventListener("pagehide", c.onLeave);
  ctx = null;
}

async function loadLibs() {
  const L = await libsP();
  // Ảnh có thuộc tính "size" (s/m/l/full): giới hạn cả bề ngang lẫn chiều cao, giữ đúng tỉ lệ ảnh.
  // "width" chỉ để đọc ảnh cũ đã chèn trước đây (lưu dạng % bề ngang).
  const SizedImage = L.Image.extend({
    addAttributes() {
      return {
        ...this.parent?.(),
        size: { default: null, parseHTML: el => el.getAttribute("data-size"), renderHTML: a => (a.size ? { "data-size": a.size } : {}) },
        width: { default: null, parseHTML: el => el.style.width || null, renderHTML: a => (a.width && !a.size ? { style: `width:${a.width}` } : {}) },
      };
    },
  });
  return {
    Editor: L.Editor,
    extensions: () => [
      L.StarterKit.configure({ heading: { levels: [1, 2, 3] } }), L.Underline, L.TextStyle, L.Color, L.Highlight.configure({ multicolor: true }),
      SizedImage.configure({ inline: false, allowBase64: true }), L.Link.configure({ openOnClick: true, autolink: true, HTMLAttributes: { target: "_blank", rel: "noopener" } }),
      L.Placeholder.configure({ placeholder: "Gõ ghi chú cho bài này… (có thể dán ảnh trực tiếp)" }),
      L.Table.configure({ resizable: false }), L.TableRow, L.TableCell, L.TableHeader,
    ],
  };
}

// số buổi = thứ tự theo ngày (cùng ngày thì theo giờ tạo)
const numberOf = id => ctx.sessions.findIndex(s => s.id === id) + 1;
const curSession = () => ctx.sessions.find(s => s.id === ctx.curS) || null;
const notesOf = s => (s ? s.notes.slice().sort((a, b) => a.position - b.position) : []);

function pickDefaultSession() {
  const ss = ctx.sessions; if (!ss.length) return null;
  const today = dayKey();
  const todays = ss.filter(s => s.date === today);
  if (todays.length) return todays[todays.length - 1].id;
  const past = ss.filter(s => s.date < today);
  return (past.length ? past[past.length - 1] : ss[0]).id;
}

async function reload(first) {
  const c = ctx;
  try { c.sessions = await c.store.sessions(); }
  catch (e) {
    const m = String(e.message || e);
    const why = /permission denied/i.test(m)
      ? "Supabase chưa cấp quyền đọc bảng. Chạy file supabase/grants.sql trong SQL Editor của Supabase rồi tải lại trang."
      : /fetch|network|load failed|timeout/i.test(m) || !navigator.onLine
        ? "Không kết nối được máy chủ ghi chú. Có thể máy đang mất mạng, mạng đang chặn trang supabase.co, hoặc project Supabase đang tạm dừng (gói miễn phí tự dừng sau 7 ngày không ai truy cập — vào supabase.com bấm Restore)."
        : "Lỗi từ máy chủ: " + esc(m);
    c.view.innerHTML = `<div class="card"><h2>Chưa đọc được dữ liệu ghi chú</h2><p class="foot">${why}</p>
      <div class="actions"><button type="button" class="btn" id="nb-retry">Thử lại</button></div></div>`;
    document.getElementById("nb-retry").onclick = () => { c.view.innerHTML = `<div class="nb-loading">Đang tải ghi chú…</div>`; reload(true); };
    return;
  }
  if (ctx !== c) return;
  if (first || !curSession()) c.curS = pickDefaultSession();
  const ns = notesOf(curSession());
  if (!ns.find(n => n.id === c.curN)) c.curN = ns[0]?.id || null;
  await render();
}

// ---------- vẽ trang ----------
async function render() {
  const c = ctx, s = curSession();
  renderBar();
  const groups = [];
  for (const x of c.sessions.slice().reverse()) {                          // mới nhất ở trên
    const m = x.date.slice(0, 7);
    if (!groups.length || groups[groups.length - 1].m !== m) groups.push({ m, items: [] });
    groups[groups.length - 1].items.push(x);
  }
  const today = dayKey();
  const list = groups.map(g => `<div class="nb-month">Tháng ${+g.m.slice(5)}/${g.m.slice(0, 4)}</div>` + g.items.map(x => `
    <button type="button" class="nb-item${x.id === c.curS ? " on" : ""}" data-s="${x.id}" aria-current="${x.id === c.curS}">
      <span class="nb-num">Buổi ${numberOf(x.id)}</span>
      <span class="nb-date">${fmtShort(x.date)}${x.date === today ? " · hôm nay" : ""}</span>
      <span class="nb-cnt">${x.notes.length} bài</span>
    </button>`).join("")).join("");
  const opts = c.sessions.slice().reverse().map(x => `<option value="${x.id}"${x.id === c.curS ? " selected" : ""}>Buổi ${numberOf(x.id)} · ${fmtShort(x.date)}${x.date === today ? " (hôm nay)" : ""}</option>`).join("");

  c.view.innerHTML = `
    ${c.store.demo ? `<div class="nb-demo"><b>Chế độ thử</b> · chưa kết nối Supabase nên ghi chú chỉ lưu trên trình duyệt này. Đăng nhập giáo viên bằng tên <b>${esc(TEACHER_USERNAME)}</b> (mật khẩu bất kỳ) để thử soạn.</div>` : ""}
    <div class="nb">
      <aside class="nb-side">
        <input type="search" id="nb-q" class="nb-search" placeholder="Tìm trong ghi chú…" value="${esc(c.query)}" aria-label="Tìm trong ghi chú">
        ${c.teacher ? `<button type="button" class="btn sm nb-add" id="nb-addS">+ Buổi mới</button>` : ""}
        ${c.sessions.length ? `<select id="nb-ssel" class="nb-ssel" aria-label="Chọn buổi">${opts}</select><nav class="nb-list" aria-label="Danh sách buổi">${list}</nav>` : ""}
      </aside>
      <section class="nb-main" id="nb-main">${c.query.trim() ? searchHTML() : s ? sessionHTML(s) : emptyHTML()}</section>
    </div>`;
  bindPage();
  if (!c.query.trim() && s && c.curN) await openEditor();
}

function emptyHTML() {
  return ctx.teacher
    ? `<div class="nb-empty"><h2>Chưa có buổi học nào</h2><p>Bấm <b>+ Buổi mới</b> để tạo Buổi 1. Ngày mặc định là hôm nay, có thể đổi sau.</p></div>`
    : `<div class="nb-empty"><h2>Chưa có ghi chú</h2><p>Giáo viên chưa tạo buổi học nào. Khi có, buổi của hôm nay sẽ tự mở ở đây.</p></div>`;
}

function sessionHTML(s) {
  const c = ctx, ns = notesOf(s), n = ns.find(x => x.id === c.curN), idx = c.sessions.findIndex(x => x.id === s.id);
  const prev = c.sessions[idx - 1], next = c.sessions[idx + 1];
  const tabs = ns.map((x, i) => `<button type="button" role="tab" class="nb-tab${x.id === c.curN ? " on" : ""}" data-n="${x.id}" aria-selected="${x.id === c.curN}">Bài ${i + 1}${x.title ? ` · ${esc(x.title)}` : ""}</button>`).join("");
  const T = c.teacher;
  return `
    <header class="nb-head">
      <div class="nb-kicker">Buổi ${numberOf(s.id)}${s.date === dayKey() ? " · hôm nay" : ""}</div>
      <h2 class="nb-title">${fmtDate(s.date)}</h2>
      ${T ? `<div class="nb-srow">
          <label class="nb-field"><span>Ngày</span><input type="date" id="nb-sdate" value="${s.date}"></label>
          <label class="nb-field nb-grow"><span>Chủ đề buổi</span><input type="text" id="nb-stitle" value="${esc(s.title)}" placeholder="Ví dụ: Ôn bài 14–15" maxlength="120"></label>
          <button type="button" class="btn ghost sm nb-danger" id="nb-delS">${c.confirm === "s" ? "Bấm lần nữa để xoá buổi" : "Xoá buổi"}</button>
        </div>` : s.title ? `<p class="nb-stopic">${esc(s.title)}</p>` : ""}
    </header>
    <div class="nb-tabs" role="tablist" aria-label="Các bài trong buổi">${tabs}${T ? `<button type="button" class="nb-tab nb-tab-add" id="nb-addN">+ Thêm bài</button>` : ""}</div>
    ${n ? `
      ${T ? `<div class="nb-nrow">
          <label class="nb-field nb-grow"><span>Tên bài</span><input type="text" id="nb-ntitle" value="${esc(n.title)}" placeholder="Ví dụ: Thể て, Kanji chương 3" maxlength="120"></label>
          <button type="button" class="btn ghost sm" id="nb-left" ${ns[0].id === n.id ? "disabled" : ""} aria-label="Chuyển bài sang trái">←</button>
          <button type="button" class="btn ghost sm" id="nb-right" ${ns[ns.length - 1].id === n.id ? "disabled" : ""} aria-label="Chuyển bài sang phải">→</button>
          <button type="button" class="btn ghost sm nb-danger" id="nb-delN">${c.confirm === "n" ? "Bấm lần nữa để xoá bài" : "Xoá bài"}</button>
        </div>` : ""}
      ${toolbarHTML()}
      <div class="nb-paper${T ? "" : " read"}"><div id="nb-editor" class="nb-editor"><div class="nb-loading">Đang mở bài…</div></div></div>`
    : `<div class="nb-empty"><p>${T ? "Buổi này chưa có bài. Bấm <b>+ Thêm bài</b> để bắt đầu ghi chú." : "Buổi này chưa có bài nào."}</p></div>`}
    <nav class="nb-pager">
      ${prev ? `<button type="button" class="btn ghost sm" data-s="${prev.id}">‹ Buổi ${numberOf(prev.id)} · ${fmtShort(prev.date)}</button>` : "<span></span>"}
      ${next ? `<button type="button" class="btn ghost sm" data-s="${next.id}">Buổi ${numberOf(next.id)} · ${fmtShort(next.date)} ›</button>` : "<span></span>"}
    </nav>`;
}

function toolbarHTML() {
  const b = (cmd, label, title) => `<button type="button" class="nb-tb" data-cmd="${cmd}" title="${title}" aria-label="${title}">${label}</button>`;
  const listen = `<button type="button" class="nb-tb nb-tb-wide" data-cmd="say" title="Bôi đen đoạn chữ Nhật rồi bấm để nghe phát âm">Nghe đoạn chọn</button>`;
  if (!ctx.teacher) return `<div class="nb-toolbar read">${listen}</div>`;
  return `<div class="nb-toolbar" role="toolbar" aria-label="Định dạng ghi chú">
    <select class="nb-tsel" id="nb-block" aria-label="Kiểu đoạn"><option value="p">Đoạn văn</option><option value="1">Tiêu đề 1</option><option value="2">Tiêu đề 2</option><option value="3">Tiêu đề 3</option></select>
    <span class="nb-sep"></span>
    ${b("bold", "<b>B</b>", "Đậm (Ctrl+B)")}${b("italic", "<i>I</i>", "Nghiêng (Ctrl+I)")}${b("underline", "<u>U</u>", "Gạch chân (Ctrl+U)")}${b("strike", "<s>S</s>", "Gạch ngang")}
    <select class="nb-tsel" id="nb-color" aria-label="Màu chữ">${TEXT_COLORS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>
    <select class="nb-tsel" id="nb-mark" aria-label="Tô nền">${MARKS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>
    <span class="nb-sep"></span>
    ${b("bullet", "• Danh sách", "Danh sách gạch đầu dòng")}${b("ordered", "1. Danh sách", "Danh sách đánh số")}${b("quote", "❝", "Trích dẫn")}
    <span class="nb-sep"></span>
    ${b("table", "Bảng", "Chèn bảng 3×3")}${b("row", "+ Hàng", "Thêm hàng bên dưới ô đang chọn")}${b("delrow", "− Hàng", "Xoá hàng đang chọn")}${b("col", "+ Cột", "Thêm cột bên phải ô đang chọn")}${b("delcol", "− Cột", "Xoá cột đang chọn")}${b("deltable", "Xoá bảng", "Xoá cả bảng")}
    <span class="nb-sep"></span>
    ${b("image", "Ảnh", "Chèn ảnh (tự nén trước khi tải lên)")}<input type="file" id="nb-file" accept="image/*" hidden>
    <select class="nb-tsel" id="nb-imgsize" aria-label="Cỡ ảnh đang chọn" title="Bấm vào một ảnh rồi chọn cỡ">
      <option value="">Cỡ ảnh</option><option value="s">Nhỏ</option><option value="m">Vừa</option><option value="l">Lớn</option><option value="full">Toàn khổ</option></select>
    ${b("clear", "Xoá định dạng", "Xoá định dạng")}${b("undo", "↶", "Hoàn tác (Ctrl+Z)")}${b("redo", "↷", "Làm lại (Ctrl+Y)")}
    <span class="nb-sep"></span>${listen}
  </div>`;
}

function searchHTML() {
  const q = ctx.query.trim().toLowerCase(), hits = [];
  for (const s of ctx.sessions) notesOf(s).forEach((n, i) => {
    const hay = `${s.title}\n${n.title}\n${n.content_text || ""}`, at = hay.toLowerCase().indexOf(q);
    if (at >= 0) hits.push({ s, n, i, snip: hay.slice(Math.max(0, at - 40), at + q.length + 60).replace(/\s+/g, " ") });
  });
  if (!hits.length) return `<div class="nb-empty"><p>Không tìm thấy “${esc(ctx.query)}” trong ghi chú.</p></div>`;
  return `<h2 class="nb-title">${hits.length} kết quả</h2><div class="nb-hits">${hits.reverse().map(h => `
    <button type="button" class="nb-hit" data-s="${h.s.id}" data-n="${h.n.id}">
      <span class="nb-num">Buổi ${numberOf(h.s.id)} · Bài ${h.i + 1}${h.n.title ? ` · ${esc(h.n.title)}` : ""}</span>
      <span class="nb-date">${fmtShort(h.s.date)}</span>
      <span class="nb-snip">…${esc(h.snip)}…</span>
    </button>`).join("")}</div>`;
}

function renderBar() {
  const c = ctx; if (!c.bar) return;
  const left = c.teacher ? `<span class="tnote">Đang soạn với tài khoản giáo viên <b>${esc(TEACHER_USERNAME)}</b></span>` : `<span class="tnote">Chế độ xem dành cho học viên</span>`;
  c.bar.innerHTML = `<div class="tleft">${left}</div><div class="tright"><span class="nb-status" id="nb-status" aria-live="polite"></span>
    ${c.teacher ? `<button type="button" class="tbtn" id="nb-clean" title="Xoá khỏi kho những ảnh không còn nằm trong bài nào">Dọn ảnh thừa</button>
      <button type="button" class="tbtn" id="nb-backup" title="Tải toàn bộ buổi và bài về máy (tệp JSON)">Sao lưu</button>` : ""}
    <button type="button" class="tbtn" id="nb-auth">${c.teacher ? "Đăng xuất" : "Đăng nhập giáo viên"}</button></div>`;
  c.bar.querySelector("#nb-auth").onclick = () => c.teacher ? signOut() : openLogin();
  const bk = c.bar.querySelector("#nb-backup"); if (bk) bk.onclick = backup;
  const cl = c.bar.querySelector("#nb-clean"); if (cl) cl.onclick = () => cleanImages(cl);
  setSave(c.save);
}

function setSave(state, msg) {
  const c = ctx; if (!c) return;
  c.save = state;
  const el = document.getElementById("nb-status"); if (!el) return;
  const text = { idle: "", pending: "Chưa lưu…", saving: "Đang lưu…", saved: c.savedAt ? `Đã lưu lúc ${fmtTime(c.savedAt)}` : "Đã lưu", error: msg || "Chưa lưu được, đang thử lại", upload: "Đang nén và tải ảnh…" }[state] || "";
  el.textContent = c.teacher ? text : ""; el.dataset.state = state;   // học viên không cần thấy trạng thái lưu
}

// ---------- gắn sự kiện ----------
function bindPage() {
  const c = ctx, v = c.view, $ = id => document.getElementById(id);
  v.querySelectorAll("[data-s]").forEach(b => b.onclick = async () => {
    await flush(); c.curS = b.dataset.s; c.curN = b.dataset.n || notesOf(curSession())[0]?.id || null; c.query = ""; c.confirm = null; await render();
    document.getElementById("nb-main")?.scrollIntoView({ block: "nearest" });
  });
  v.querySelectorAll(".nb-tab[data-n]").forEach(b => b.onclick = async () => { if (b.dataset.n === c.curN) return; await flush(); c.curN = b.dataset.n; c.confirm = null; await render(); });
  const sel = $("nb-ssel"); if (sel) sel.onchange = async () => { await flush(); c.curS = sel.value; c.curN = notesOf(curSession())[0]?.id || null; await render(); };
  const q = $("nb-q"); if (q) q.oninput = () => { c.query = q.value; clearTimeout(c.qT); c.qT = setTimeout(async () => { const pos = q.selectionStart; await flush(); await render(); const q2 = $("nb-q"); q2.focus(); q2.setSelectionRange(pos, pos); }, 250); };
  if (!c.teacher) return;
  const s = curSession();
  if ($("nb-addS")) $("nb-addS").onclick = addSession;
  if (!s || c.query.trim()) return;          // đang xem kết quả tìm kiếm thì không có ô sửa buổi/bài
  $("nb-sdate").onchange = async e => { if (!e.target.value) return; await guard(() => c.store.updateSession(s.id, { date: e.target.value })); await reload(); };
  $("nb-stitle").oninput = e => { clearTimeout(c.sT); setSave("pending"); c.sT = setTimeout(async () => { await guard(() => c.store.updateSession(s.id, { title: e.target.value })); s.title = e.target.value; c.savedAt = new Date(); setSave("saved"); }, 800); };
  $("nb-delS").onclick = async () => {
    if (c.confirm !== "s") { c.confirm = "s"; await render(); return; }
    c.confirm = null; c.dirty = false; await guard(() => c.store.deleteSession(s.id)); c.curS = null; await reload(true); toast("Đã xoá buổi.");
  };
  if ($("nb-addN")) $("nb-addN").onclick = addNote;
  const n = notesOf(s).find(x => x.id === c.curN); if (!n) return;
  $("nb-ntitle").oninput = e => {
    n.title = e.target.value;
    const tab = v.querySelector(`.nb-tab[data-n="${n.id}"]`), i = notesOf(s).findIndex(x => x.id === n.id);
    if (tab) tab.textContent = `Bài ${i + 1}${n.title ? ` · ${n.title}` : ""}`;
    clearTimeout(c.titleTimer); setSave("pending");
    c.titleTimer = setTimeout(async () => { await guard(() => c.store.updateNote(n.id, { title: n.title })); c.savedAt = new Date(); setSave("saved"); }, 800);
  };
  $("nb-left").onclick = () => move(-1);
  $("nb-right").onclick = () => move(1);
  $("nb-delN").onclick = async () => {
    if (c.confirm !== "n") { c.confirm = "n"; await render(); return; }
    c.confirm = null; c.dirty = false; clearTimeout(c.timer);
    await guard(() => c.store.deleteNote(n.id));
    const rest = notesOf(s).filter(x => x.id !== n.id);
    await Promise.all(rest.map((x, i) => x.position !== i + 1 ? c.store.updateNote(x.id, { position: i + 1 }) : null));
    c.curN = rest[0]?.id || null; await reload(); toast("Đã xoá bài.");
  };
}

async function guard(fn) {
  try { return await fn(); }
  catch (e) { setSave("error", "Lỗi: " + (e.message || e)); toast("Chưa lưu được: " + (e.message || e)); throw e; }
}

async function addSession() {
  const c = ctx, today = dayKey();
  await flush();
  const s = await guard(() => c.store.addSession(today));
  c.curS = s.id;
  const n = await guard(() => c.store.addNote(s.id, 1));
  c.curN = n.id; c.query = "";
  await reload();
  toast(`Đã tạo Buổi ${numberOf(s.id)} (${fmtShort(today)}). Có thể đổi ngày ở ô Ngày.`);
}

async function addNote() {
  const c = ctx, s = curSession(); if (!s) return;
  await flush();
  const n = await guard(() => c.store.addNote(s.id, notesOf(s).length + 1));
  c.curN = n.id; await reload();
  document.getElementById("nb-ntitle")?.focus();
}

async function move(dir) {
  const c = ctx, ns = notesOf(curSession()), i = ns.findIndex(x => x.id === c.curN), j = i + dir;
  if (i < 0 || j < 0 || j >= ns.length) return;
  await flush();
  [ns[i], ns[j]] = [ns[j], ns[i]];
  await guard(() => Promise.all(ns.map((x, k) => c.store.updateNote(x.id, { position: k + 1 }))));
  await reload();
}

// ---------- trình soạn thảo ----------
async function openEditor() {
  const c = ctx, id = c.curN, host = document.getElementById("nb-editor");
  if (!host) return;
  let note;
  try { note = await c.store.note(id); } catch (e) { host.innerHTML = `<p class="foot">Không mở được bài: ${esc(e.message || e)}</p>`; return; }
  if (ctx !== c || c.curN !== id) return;
  // bản nháp chưa gửi được lần trước (mất mạng) thì ưu tiên bản nháp
  const draft = c.teacher ? lsGet("minna36-note-draft-" + id, null) : null;
  const content = draft && (!note.updated_at || draft.at > note.updated_at) ? draft.content : note.content;
  if (c.editor) c.editor.destroy();
  host.innerHTML = "";
  c.editor = new c.libs.Editor({
    element: host, extensions: c.libs.extensions(), editable: c.teacher,
    content: isEmptyDoc(content) ? "" : content,
    editorProps: {
      attributes: { class: "nb-doc", "aria-label": "Nội dung ghi chú" },
      handlePaste: (view, event) => pasteImages(event.clipboardData?.files),
      handleDrop: (view, event) => pasteImages(event.dataTransfer?.files),
    },
    onUpdate: () => { if (c.teacher) scheduleSave(); },
    onSelectionUpdate: syncToolbar, onTransaction: syncToolbar,
  });
  if (draft && content === draft.content) scheduleSave();
  bindToolbar();
  syncToolbar();
}

function pasteImages(files) {
  if (!ctx?.teacher || !files || !files.length) return false;
  const imgs = [...files].filter(f => f.type.startsWith("image/"));
  if (!imgs.length) return false;
  imgs.forEach(insertImage);
  return true;
}

async function insertImage(file) {
  const c = ctx;
  try {
    setSave("upload");
    const { blob, ext, w, h } = await compressImage(file);
    const url = await c.store.uploadImage(blob, ext);
    if (ctx !== c || !c.editor) return;
    // cỡ mặc định "Vừa" (khung 420px); ảnh vốn nhỏ hơn khung thì giữ cỡ thật
    const size = Math.max(w, h) <= 420 ? null : "m";
    c.editor.chain().focus().setImage({ src: url, alt: file.name || "Ảnh ghi chú", size }).createParagraphNear().run();
    toast(`Đã chèn ảnh (đã nén còn ${Math.max(1, Math.round(blob.size / 1024))} KB).`);
  } catch (e) { setSave("error", "Chưa tải được ảnh"); toast("Chưa tải được ảnh: " + (e.message || e)); }
}

function bindToolbar() {
  const c = ctx, tb = c.view.querySelector(".nb-toolbar"); if (!tb) return;
  const ed = () => c.editor.chain().focus();
  const run = {
    bold: () => ed().toggleBold().run(), italic: () => ed().toggleItalic().run(), underline: () => ed().toggleUnderline().run(), strike: () => ed().toggleStrike().run(),
    bullet: () => ed().toggleBulletList().run(), ordered: () => ed().toggleOrderedList().run(), quote: () => ed().toggleBlockquote().run(),
    table: () => ed().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), row: () => ed().addRowAfter().run(), col: () => ed().addColumnAfter().run(), deltable: () => ed().deleteTable().run(),
    delrow: () => ed().deleteRow().run(), delcol: () => ed().deleteColumn().run(),
    image: () => document.getElementById("nb-file").click(),
    clear: () => ed().unsetAllMarks().clearNodes().run(), undo: () => ed().undo().run(), redo: () => ed().redo().run(),
    say: () => {
      const sel = c.editor.state.selection, text = c.editor.state.doc.textBetween(sel.from, sel.to, " ").trim() || String(getSelection() || "").trim();
      if (!text) { toast("Bôi đen đoạn chữ Nhật cần nghe trước."); return; }
      c.h.say?.(text);
    },
  };
  tb.querySelectorAll("[data-cmd]").forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => run[b.dataset.cmd]?.(); });
  const block = document.getElementById("nb-block");
  if (block) block.onchange = () => { block.value === "p" ? ed().setParagraph().run() : ed().toggleHeading({ level: +block.value }).run(); };
  const color = document.getElementById("nb-color");
  if (color) color.onchange = () => { color.value ? ed().setColor(color.value).run() : ed().unsetColor().run(); };
  const mark = document.getElementById("nb-mark");
  if (mark) mark.onchange = () => { mark.value ? ed().setHighlight({ color: mark.value }).run() : ed().unsetHighlight().run(); };
  const size = document.getElementById("nb-imgsize");
  if (size) size.onchange = () => { if (size.value) c.editor.chain().focus().updateAttributes("image", { size: size.value, width: null }).run(); };
  const file = document.getElementById("nb-file");
  if (file) file.onchange = () => { [...file.files].forEach(insertImage); file.value = ""; };
}

function syncToolbar() {
  const c = ctx; if (!c?.editor || !c.teacher) return;
  const e = c.editor, tb = c.view.querySelector(".nb-toolbar"); if (!tb) return;
  const act = { bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"),
    bullet: e.isActive("bulletList"), ordered: e.isActive("orderedList"), quote: e.isActive("blockquote") };
  tb.querySelectorAll("[data-cmd]").forEach(b => { if (b.dataset.cmd in act) b.setAttribute("aria-pressed", String(act[b.dataset.cmd])); });
  const inTable = e.isActive("table");
  ["row", "col", "delrow", "delcol", "deltable"].forEach(k => { const b = tb.querySelector(`[data-cmd="${k}"]`); if (b) b.disabled = !inTable; });
  const ud = { undo: e.can().undo(), redo: e.can().redo() };
  Object.entries(ud).forEach(([k, v]) => { const b = tb.querySelector(`[data-cmd="${k}"]`); if (b) b.disabled = !v; });
  const size = document.getElementById("nb-imgsize");
  if (size) { const img = e.isActive("image"); size.disabled = !img; const sv = img ? e.getAttributes("image").size || "" : ""; size.value = [...size.options].some(o => o.value === sv) ? sv : ""; }
  const block = document.getElementById("nb-block");
  if (block) block.value = [1, 2, 3].find(l => e.isActive("heading", { level: l })) ? String([1, 2, 3].find(l => e.isActive("heading", { level: l }))) : "p";
  const color = document.getElementById("nb-color");
  if (color) { const v = e.getAttributes("textStyle").color || ""; color.value = TEXT_COLORS.some(x => x[0] === v) ? v : ""; }
  const mark = document.getElementById("nb-mark");
  if (mark) { const v = e.getAttributes("highlight").color || ""; mark.value = MARKS.some(x => x[0] === v) ? v : ""; }
}

// ---------- tự lưu ----------
function scheduleSave() {
  const c = ctx; c.dirty = true; setSave("pending");
  lsSet("minna36-note-draft-" + c.curN, { at: new Date().toISOString(), content: c.editor.getJSON() });
  clearTimeout(c.timer); c.timer = setTimeout(flush, 1000);
}

async function flush() {
  const c = ctx; if (!c || !c.dirty || !c.editor || !c.curN) return;
  const id = c.curN, content = c.editor.getJSON(), text = c.editor.getText({ blockSeparator: "\n" }).replace(/\n{3,}/g, "\n\n").trim();
  c.dirty = false; clearTimeout(c.timer); setSave("saving");
  try {
    await c.store.updateNote(id, { content, content_text: text });
    try { localStorage.removeItem("minna36-note-draft-" + id); } catch (e) {}
    const n = curSession()?.notes.find(x => x.id === id); if (n) n.content_text = text;
    if (ctx === c) { c.savedAt = new Date(); if (!c.dirty) setSave("saved"); }
  } catch (e) {
    if (ctx !== c) return;
    c.dirty = true; setSave("error");
    clearTimeout(c.retry); c.retry = setTimeout(flush, 5000);
  }
}

// ---------- cập nhật tức thời ----------
function onRemoteChange(table, payload) {
  const c = ctx; if (!c) return;
  clearTimeout(c.reloadT);
  c.reloadT = setTimeout(async () => {
    if (c.teacher) return;                         // giáo viên là người sửa duy nhất, bỏ qua tiếng vọng của chính mình
    const changedId = payload?.new?.id || payload?.old?.id;
    if (table === "notes" && changedId === c.curN && c.editor && payload.eventType === "UPDATE") {
      const n = await c.store.note(c.curN).catch(() => null);
      if (n && ctx === c && c.editor) { const y = scrollY; c.editor.commands.setContent(isEmptyDoc(n.content) ? "" : n.content, false); scrollTo(0, y); }
      c.sessions = await c.store.sessions();
      return;
    }
    await reload();
  }, 400);
}

// ---------- đăng nhập ----------
function openLogin() {
  const c = ctx;
  const wrap = document.createElement("div");
  wrap.className = "nb-modal";
  wrap.innerHTML = `<form class="nb-login card" id="nb-login" novalidate>
      <h2>Đăng nhập giáo viên</h2>
      <label class="nb-field"><span>Tên đăng nhập</span><input id="nb-user" name="username" autocomplete="username" required value="${esc(TEACHER_USERNAME)}"></label>
      <label class="nb-field"><span>Mật khẩu</span><input id="nb-pass" name="password" type="password" autocomplete="current-password" required></label>
      <p class="nb-err" id="nb-err" role="alert"></p>
      <div class="actions"><button type="button" class="btn ghost" id="nb-cancel">Huỷ</button><button type="submit" class="btn" id="nb-go">Đăng nhập</button></div>
    </form>`;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.querySelector("#nb-cancel").onclick = close;
  wrap.onclick = e => { if (e.target === wrap) close(); };
  wrap.onkeydown = e => { if (e.key === "Escape") close(); };
  wrap.querySelector("#nb-pass").focus();
  wrap.querySelector("form").onsubmit = async e => {
    e.preventDefault();
    const u = wrap.querySelector("#nb-user").value, p = wrap.querySelector("#nb-pass").value, err = wrap.querySelector("#nb-err"), go = wrap.querySelector("#nb-go");
    if (!u.trim() || !p) { err.textContent = "Nhập tên đăng nhập và mật khẩu."; return; }
    go.disabled = true; go.textContent = "Đang đăng nhập…"; err.textContent = "";
    try {
      await c.store.signIn(u, p);
      c.teacher = await c.store.isTeacher();
      if (!c.teacher) { await c.store.signOut(); throw new Error("Tài khoản này không có quyền soạn ghi chú."); }
      close(); await reload(); toast("Đã đăng nhập. Ghi chú sẽ tự lưu khi bạn gõ.");
    } catch (ex) { err.textContent = ex.message || "Không đăng nhập được."; go.disabled = false; go.textContent = "Đăng nhập"; }
  };
}

async function signOut() {
  const c = ctx; await flush(); await c.store.signOut(); c.teacher = false; await reload(); toast("Đã đăng xuất.");
}

// Sao lưu: tải toàn bộ buổi + bài (kể cả nội dung, link ảnh) về máy dưới dạng một tệp JSON.
// Ảnh nằm trong kho Supabase; tệp sao lưu giữ đường link tới ảnh.
async function backup() {
  const c = ctx;
  try {
    await flush();
    const sessions = await c.store.exportAll();
    const data = { app: "Luyện đề Minna 1–36 · Ghi chú buổi học", exported_at: new Date().toISOString(), sessions };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `ghi-chu-buoi-hoc-${dayKey()}.json` });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    const nNotes = sessions.reduce((k, s) => k + (s.notes?.length || 0), 0);
    toast(`Đã tải bản sao lưu: ${sessions.length} buổi, ${nNotes} bài.`);
  } catch (e) { toast("Chưa sao lưu được: " + (e.message || e)); }
}

// Dọn ảnh thừa: ảnh đã xoá khỏi bài, hoặc thuộc bài/buổi đã xoá, vẫn nằm trong kho Supabase.
// Bấm lần 1: đếm ảnh thừa. Bấm lần 2 (trong 15 giây): xoá. Bỏ qua ảnh mới tải lên trong 10 phút gần nhất.
const fmtSize = b => !b ? "0 KB" : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
async function cleanImages(btn) {
  const c = ctx; if (!c) return;
  const reset = () => { c.pendingClean = null; if (btn.isConnected) { btn.textContent = "Dọn ảnh thừa"; btn.classList.remove("nb-danger"); } };
  try {
    if (!c.pendingClean) {
      btn.disabled = true; btn.textContent = "Đang kiểm tra…";
      await flush();
      const [files, sessions] = await Promise.all([c.store.listImages(), c.store.exportAll()]);
      const used = new Set();
      const walk = n => {
        if (!n) return;
        if (n.type === "image" && n.attrs?.src) { const p = String(n.attrs.src).split("/note-images/")[1]; if (p) used.add(decodeURIComponent(p.split("?")[0])); }
        (n.content || []).forEach(walk);
      };
      sessions.forEach(s => (s.notes || []).forEach(n => walk(n.content)));
      const cutoff = Date.now() - 10 * 60 * 1000;
      const orphans = files.filter(f => !used.has(f.path) && (!f.created || new Date(f.created).getTime() < cutoff));
      const total = files.reduce((a, f) => a + f.size, 0);
      btn.disabled = false;
      if (!orphans.length) { reset(); toast(`Không có ảnh thừa. Kho đang có ${files.length} ảnh, tổng ${fmtSize(total)}.`); return; }
      const size = orphans.reduce((a, f) => a + f.size, 0);
      c.pendingClean = orphans;
      btn.textContent = `Xoá ${orphans.length} ảnh thừa (${fmtSize(size)})?`; btn.classList.add("nb-danger");
      toast(`Có ${orphans.length}/${files.length} ảnh không còn dùng trong bài nào. Bấm lần nữa để xoá vĩnh viễn.`);
      clearTimeout(c.cleanT); c.cleanT = setTimeout(reset, 15000);
      return;
    }
    const list = c.pendingClean; clearTimeout(c.cleanT);
    btn.disabled = true; btn.textContent = "Đang xoá…";
    await c.store.removeImages(list.map(f => f.path));
    btn.disabled = false; reset();
    toast(`Đã xoá ${list.length} ảnh thừa, giải phóng ${fmtSize(list.reduce((a, f) => a + f.size, 0))}.`);
  } catch (e) { btn.disabled = false; reset(); toast("Chưa dọn được ảnh: " + (e.message || e)); }
}

function toast(msg) { ctx?.h.toast ? ctx.h.toast(msg) : console.log(msg); }

// ---------- giao diện (CSS dùng token màu của trang chính) ----------
function injectStyle() {
  if (document.getElementById("nb-style")) return;
  const st = document.createElement("style");
  st.id = "nb-style";
  st.textContent = `
.nb-loading { padding: 40px 0; text-align: center; color: var(--muted); }
.nb-demo { background: var(--accent-soft); border-radius: 10px; padding: 10px 14px; font-size: 0.86rem; margin-bottom: 14px; }
.nb { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 18px; align-items: start; }
.nb-side { position: sticky; top: calc(env(safe-area-inset-top, 0px) + var(--nav-h, 0px) + 12px); display: flex; flex-direction: column; gap: 10px; max-height: calc(100vh - var(--nav-h, 0px) - 40px); }
.nb-search { font: inherit; width: 100%; box-sizing: border-box; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--fg); }
.nb-add { width: 100%; }
.nb-ssel { display: none; }
.nb-list { display: flex; flex-direction: column; gap: 4px; overflow-y: auto; padding-right: 2px; }
.nb-month { font-size: 0.72rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); margin: 8px 0 2px; }
.nb-item { display: grid; grid-template-columns: 1fr auto; gap: 0 8px; text-align: left; font: inherit; padding: 8px 10px; border-radius: 10px; border: 1px solid transparent; background: none; color: var(--fg); cursor: pointer; }
.nb-item:hover { background: var(--surface); border-color: var(--line); }
.nb-item.on { background: var(--surface); border-color: var(--accent); }
.nb-num { font-weight: 600; }
.nb-date { font-size: 0.8rem; color: var(--muted); font-variant-numeric: tabular-nums; }
.nb-item .nb-date { grid-column: 1; }
.nb-cnt { grid-column: 2; grid-row: 1 / span 2; align-self: center; font-size: 0.75rem; color: var(--muted); }
.nb-main { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 20px 22px; min-width: 0; display: flex; flex-direction: column; gap: 14px; }
.nb-kicker { font-size: 0.75rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent); }
.nb-title { margin: 2px 0 0; font-size: 1.35rem; }
.nb-stopic { margin: 4px 0 0; color: var(--muted); }
.nb-srow, .nb-nrow { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; margin-top: 10px; }
.nb-field { display: flex; flex-direction: column; gap: 4px; font-size: 0.75rem; color: var(--muted); }
.nb-field input { font: inherit; font-size: 0.92rem; color: var(--fg); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 7px 10px; }
.nb-field input:focus-visible, .nb-search:focus-visible, .nb-tsel:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.nb-grow { flex: 1 1 220px; }
.nb-danger { color: var(--bad); border-color: var(--bad); }
.nb-tabs { display: flex; gap: 6px; overflow-x: auto; overflow-y: hidden; border-bottom: 1px solid var(--line); scrollbar-width: none; flex: none; }
.nb-tabs::-webkit-scrollbar { display: none; }
.nb-tab { font: inherit; font-size: 0.9rem; white-space: nowrap; padding: 8px 12px; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; background: none; color: var(--muted); cursor: pointer; max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
.nb-tab:hover { color: var(--fg); }
.nb-tab.on { color: var(--accent); border-bottom-color: var(--accent); font-weight: 600; }
.nb-tab-add { color: var(--accent); }
.nb-toolbar { position: sticky; top: calc(env(safe-area-inset-top, 0px) + var(--nav-h, 0px)); z-index: 5; display: flex; flex-wrap: wrap; gap: 4px; align-items: center; padding: 6px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.nb-toolbar.read { justify-content: flex-end; border: 0; padding: 0; position: static; }
.nb-tb { font: inherit; font-size: 0.9rem; min-width: 34px; height: 34px; padding: 0 8px; border-radius: 7px; border: 1px solid transparent; background: none; color: var(--fg); cursor: pointer; }
.nb-tb:hover:not(:disabled) { background: var(--accent-soft); }
.nb-tb[aria-pressed="true"] { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
.nb-tb:disabled { opacity: 0.35; cursor: default; }
.nb-tb-wide { border-color: var(--line); }
.nb-tsel:disabled { opacity: 0.45; }
.nb-tsel { font: inherit; font-size: 0.88rem; height: 34px; border-radius: 7px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); padding: 0 6px; max-width: 150px; }
.nb-sep { width: 1px; height: 22px; background: var(--line); margin: 0 4px; }
/* trang giấy: khổ chữ lớn, đủ rộng để đọc và soạn thoải mái */
.nb-paper { border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
.nb-paper.read { border: 0; background: none; }
.nb-doc { min-height: 62vh; padding: 28px 36px 40px; outline: none; font-size: 1.12rem; line-height: 1.85; word-break: break-word; }
.nb-paper.read .nb-doc { font-size: 1.15rem; min-height: 0; padding: 6px 2px; }
.nb-doc:focus-visible { box-shadow: inset 0 0 0 2px var(--accent-soft); border-radius: 12px; }
.nb-doc h1 { font-size: 1.6rem; line-height: 1.35; margin: 22px 0 10px; } .nb-doc h2 { font-size: 1.35rem; line-height: 1.4; margin: 20px 0 8px; } .nb-doc h3 { font-size: 1.15rem; margin: 16px 0 6px; }
.nb-doc > :first-child { margin-top: 0; }
.nb-doc p { margin: 0 0 10px; } .nb-doc ul, .nb-doc ol { padding-left: 1.5em; margin: 0 0 10px; } .nb-doc li { margin: 2px 0; }
.nb-doc blockquote { margin: 10px 0; padding: 6px 16px; border-left: 3px solid var(--accent); color: var(--muted); }
/* ảnh: căn giữa, bo nhẹ, giữ tỉ lệ. Cỡ = khung vuông tối đa (ảnh dọc bị giới hạn theo chiều cao, ảnh ngang theo bề ngang) */
.nb-doc img { display: block; width: auto; height: auto; max-width: 100%; margin: 14px auto; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); }
.nb-doc img[data-size="s"] { max-width: min(220px, 100%); max-height: 220px; }
.nb-doc img[data-size="m"] { max-width: min(420px, 100%); max-height: 420px; }
.nb-doc img[data-size="l"] { max-width: min(680px, 100%); max-height: 680px; }
.nb-doc img[data-size="full"] { width: 100%; max-height: none; }
.nb-doc img.ProseMirror-selectednode { outline: 2px solid var(--accent); outline-offset: 3px; }
.nb-doc table { border-collapse: collapse; width: 100%; margin: 8px 0; table-layout: fixed; }
.nb-doc td, .nb-doc th { border: 1px solid var(--line); padding: 6px 8px; vertical-align: top; }
.nb-doc th { background: var(--accent-soft); text-align: left; }
.nb-doc .selectedCell { background: var(--accent-soft); }
.nb-doc a { color: var(--accent); }
.nb-doc mark { border-radius: 3px; padding: 0 2px; color: inherit; }
.nb-doc p.is-editor-empty:first-child::before { content: attr(data-placeholder); color: var(--muted); float: left; height: 0; pointer-events: none; }
.nb-pager { display: flex; justify-content: space-between; gap: 10px; border-top: 1px solid var(--line); padding-top: 12px; }
.nb-empty { padding: 30px 6px; color: var(--muted); }
.nb-empty h2 { color: var(--fg); margin: 0 0 6px; font-size: 1.15rem; }
.nb-hits { display: flex; flex-direction: column; gap: 8px; }
.nb-hit { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; text-align: left; font: inherit; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); cursor: pointer; }
.nb-hit:hover { border-color: var(--accent); }
.nb-snip { grid-column: 1 / -1; font-size: 0.85rem; color: var(--muted); }
.nb-status { font-size: 0.82rem; color: var(--muted); font-variant-numeric: tabular-nums; }
.nb-status[data-state="error"] { color: var(--bad); }
.nb-status[data-state="saved"] { color: var(--ok); }
.nb-modal { position: fixed; inset: 0; z-index: 30; background: rgba(10, 14, 25, 0.45); display: flex; align-items: center; justify-content: center;
  padding: max(16px, env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) max(16px, env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px)); }
.nb-login { width: min(380px, 100%); gap: 12px; }
.nb-login h2 { margin: 0; }
.nb-err { margin: 0; min-height: 1.2em; color: var(--bad); font-size: 0.85rem; }
@media (max-width: 760px) {
  .nb { grid-template-columns: 1fr; }
  .nb-side { position: static; max-height: none; }
  .nb-list { display: none; }
  .nb-ssel { display: block; font: inherit; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--fg); }
  .nb-main { padding: 16px 14px; }
  .nb-doc { padding: 16px 14px 24px; font-size: 1.05rem; min-height: 50vh; }
  .nb-doc img[style] { width: auto !important; }
}`;
  document.head.appendChild(st);
}
