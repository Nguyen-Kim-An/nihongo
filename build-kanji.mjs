// Ghép dữ liệu kanji trong thư mục kanji/ vào minna-quiz.html.
// Sửa file kanji/*.txt xong thì chạy:  node build-kanji.mjs  rồi  node build-index.mjs
// Mỗi dòng: chữ|Hán Việt|nghĩa|On|Kun|từ:cách đọc:nghĩa;từ:cách đọc:nghĩa
// Dòng nhóm: # N5 1 Tên nhóm
import fs from "fs";

const files = ["kanji/kanji-n5.txt", "kanji/kanji-n4.txt"];
const lines = [], problems = [], seen = new Map();
let group = null, count = 0;
for (const f of files) {
  for (const raw of fs.readFileSync(new URL("./" + f, import.meta.url), "utf8").split(/\r?\n/)) {
    const t = raw.trim(); if (!t) continue;
    if (t.startsWith("#")) {
      if (!/^# N[45] [\d-]+ .+$/.test(t)) problems.push(`Dòng nhóm sai: ${t}`);
      group = t; lines.push(t); continue;
    }
    const p = t.split("|");
    if (p.length !== 6) problems.push(`Cần 6 cột: ${t}`);
    else {
      if (seen.has(p[0])) problems.push(`Chữ ${p[0]} bị trùng (${seen.get(p[0])} và ${group})`);
      seen.set(p[0], group);
      for (const ex of p[5].split(";").filter(Boolean)) if (ex.split(":").length !== 3) problems.push(`Ví dụ sai ở ${p[0]}: ${ex}`);
    }
    if (!group) problems.push(`Chữ trước dòng nhóm: ${t}`);
    lines.push(t); count++;
  }
}
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }

const page = new URL("./minna-quiz.html", import.meta.url);
const src = fs.readFileSync(page, "utf8");
const re = /^const KRAW = .*;$/m;
if (!re.test(src)) throw new Error("Không tìm thấy dòng const KRAW trong minna-quiz.html");
fs.writeFileSync(page, src.replace(re, () => "const KRAW = " + JSON.stringify(lines.join("\n")) + ";"));
console.log(`Đã ghép ${count} chữ kanji vào minna-quiz.html`);
