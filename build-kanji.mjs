// Ghép dữ liệu kanji trong thư mục kanji/ vào minna-quiz.html.
// Sửa file kanji/*.txt xong thì chạy:  node build-kanji.mjs  rồi  node build-index.mjs
// kanji-n5.txt, kanji-n4.txt — mỗi dòng: chữ|Hán Việt|nghĩa|On|Kun|từ:cách đọc:nghĩa;…   Dòng nhóm: # N5 1 Tên
// bo-thu.txt — mỗi dòng: chữ|bộ thủ|giải nghĩa
import fs from "fs";
import { missing } from "./kanji/check-readings.mjs";

const read = f => fs.readFileSync(new URL("./" + f, import.meta.url), "utf8").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
const problems = [];

const bo = new Map();
for (const t of read("kanji/bo-thu.txt")) {
  if (t.startsWith("#")) continue;
  const p = t.split("|");
  if (p.length !== 3 || !p[1]) problems.push(`bo-thu.txt cần 3 cột: ${t}`);
  else if (bo.has(p[0])) problems.push(`bo-thu.txt trùng chữ ${p[0]}`);
  else bo.set(p[0], p.slice(1));
}

const lines = [], seen = new Map();
let group = null, count = 0;
for (const f of ["kanji/kanji-n5.txt", "kanji/kanji-n4.txt"]) {
  for (const t of read(f)) {
    if (t.startsWith("#")) {
      if (!/^# N[45] [\d-]+ .+$/.test(t)) problems.push(`Dòng nhóm sai: ${t}`);
      group = t; lines.push(t); continue;
    }
    const p = t.split("|");
    if (!group) problems.push(`Chữ trước dòng nhóm: ${t}`);
    if (p.length !== 6) { problems.push(`Cần 6 cột: ${t}`); continue; }
    if (seen.has(p[0])) problems.push(`Chữ ${p[0]} bị trùng (${seen.get(p[0])} và ${group})`);
    seen.set(p[0], group);
    for (const ex of p[5].split(";").filter(Boolean)) if (ex.split(":").length !== 3) problems.push(`Ví dụ sai ở ${p[0]}: ${ex}`);
    const b = bo.get(p[0]);
    if (!b) problems.push(`Thiếu bộ thủ cho chữ ${p[0]} trong bo-thu.txt`);
    lines.push(b ? `${t}|${b[0]}|${b[1]}` : t);
    count++;
  }
}
for (const k of bo.keys()) if (!seen.has(k)) problems.push(`bo-thu.txt có chữ ${k} không nằm trong danh sách kanji`);
// câu tập đọc (kanji/doc-cau.txt): mỗi câu có ít nhất một {chữ|cách đọc}, nhóm phải trùng mã bài ở trên
const groups = new Set(lines.filter(l => l.startsWith("# ")).map(l => l.split(" ").slice(1, 3).join(" ")));
const doc = [];
let dg = null, nSent = 0;
for (const t of read("kanji/doc-cau.txt")) {
  if (t.startsWith("#")) {
    const m = t.match(/^# (N[45] [\d-]+)$/);
    if (m) { dg = m[1]; if (!groups.has(dg)) problems.push("doc-cau.txt: không có bài " + dg); doc.push("# " + dg); }
    continue;
  }
  if (!dg) { problems.push("doc-cau.txt: câu trước dòng nhóm: " + t); continue; }
  const marks = t.match(/\{[^{}|]+\|[^{}|]+\}/g) || [];
  if (!marks.length) problems.push("doc-cau.txt: câu không có {chữ|cách đọc}: " + t);
  if ((t.match(/[{}]/g) || []).length !== marks.length * 2) problems.push("doc-cau.txt: ngoặc {} sai: " + t);
  doc.push(t); nSent++;
}
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }

const page = new URL("./minna-quiz.html", import.meta.url);
const src = fs.readFileSync(page, "utf8");
const re = /^const KRAW = .*;$/m;
if (!re.test(src)) throw new Error("Không tìm thấy dòng const KRAW trong minna-quiz.html");
const reDoc = /^const KDOC = .*;$/m;
if (!reDoc.test(src)) throw new Error("Không tìm thấy dòng const KDOC trong minna-quiz.html");
fs.writeFileSync(page, src.replace(re, () => "const KRAW = " + JSON.stringify(lines.join("\n")) + ";").replace(reDoc, () => "const KDOC = " + JSON.stringify(doc.join("\n")) + ";"));
console.log(`Đã ghép ${count} chữ kanji (có bộ thủ) và ${nSent} câu tập đọc vào minna-quiz.html`);
