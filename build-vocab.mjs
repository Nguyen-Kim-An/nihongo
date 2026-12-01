// Ghép từ vựng trong thư mục tu-vung/ (mọi file bai-*.txt) vào minna-quiz.html và tạo file nhập Anki.
// Sửa từ vựng xong thì chạy:  node build-vocab.mjs  rồi  node build-index.mjs
// Mỗi dòng: từ|cách đọc|nghĩa[|ghi chú]   (cách đọc để trống nếu từ viết bằng kana).  Dòng bài: # 12
// Ghi chú (cột 4, tuỳ chọn): "い" / "な" cho tính từ, hoặc cách dùng trợ từ của động từ, ví dụ "N(người) に あいます".
// Nhóm động từ (I / II / III) do trang tự tính, không cần ghi.
import fs from "fs";

const dir = new URL("./tu-vung/", import.meta.url);
const files = fs.readdirSync(dir).filter(f => /^bai-\d+-\d+\.txt$/.test(f)).sort((a, b) => parseInt(a.slice(4)) - parseInt(b.slice(4)));
const map = {}, problems = [];
let cur = null;
for (const f of files) {
  for (const raw of fs.readFileSync(new URL(f, dir), "utf8").split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const m = line.match(/^# (\d+)$/);
    if (m) { cur = +m[1]; if (map[cur]) problems.push(`Bài ${cur} bị lặp (${f})`); map[cur] = []; continue; }
    const p = line.split("|");
    if (cur === null) problems.push(`Từ trước dòng bài: ${line}`);
    else if (p.length < 3 || p.length > 4 || !p[0] || !p[2]) problems.push(`Bài ${cur}: cần 3 hoặc 4 cột → ${line}`);
    else map[cur].push(line);
  }
}
const lessons = Object.keys(map).map(Number).sort((a, b) => a - b);
for (let i = 1; i <= lessons[lessons.length - 1]; i++) if (!map[i]) problems.push(`Thiếu bài ${i}`);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }

const page = new URL("./minna-quiz.html", import.meta.url);
let src = fs.readFileSync(page, "utf8");
const start = src.indexOf("const VRAW = "), end = src.indexOf("\nconst VOCAB = {};");
if (start < 0 || end < 0) throw new Error("Không tìm thấy const VRAW trong minna-quiz.html");
const obj = Object.fromEntries(lessons.map(l => [l, map[l].join("\n")]));
src = src.slice(0, start) + "const VRAW = " + JSON.stringify(obj) + ";" + src.slice(end);
fs.writeFileSync(page, src);

const tsv = lessons.flatMap(l => map[l].map(line => { const [w, r, m, t] = line.split("|"); return `${m}${t ? (t === "い" || t === "な" ? ` (tính từ ${t})` : ` · ${t}`) : ""}\t${w}${r ? " (" + r + ")" : ""}\tMinna_Bai_${String(l).padStart(2, "0")}`; }));
fs.writeFileSync(new URL("anki-minna.txt", dir), "#separator:tab\n#html:false\n#tags column:3\n" + tsv.join("\n") + "\n");
console.log(`Đã ghép ${tsv.length} từ của ${lessons.length} bài (1–${lessons[lessons.length - 1]}) vào minna-quiz.html; file Anki: tu-vung/anki-minna.txt`);
