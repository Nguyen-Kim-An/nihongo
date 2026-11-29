// Ghép icon Lottie trong thư mục icons/ (mọi tệp *.json) vào dòng `const UA = …;` của minna-quiz.html.
// Chạy:  node build-icons.mjs  rồi  node build-index.mjs
import fs from "fs";

const dir = new URL("./icons/", import.meta.url);
const icons = {};
for (const f of fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort()) {
  const data = JSON.parse(fs.readFileSync(new URL(f, dir), "utf8"));      // báo lỗi nếu tệp không phải JSON hợp lệ
  if (!Array.isArray(data.layers) || !data.op) throw new Error(`${f} không giống tệp Lottie`);
  icons[f.replace(/\.json$/, "")] = data;
}
// "<\/" để chuỗi JSON không thể đóng thẻ <script> của trang
const json = JSON.stringify(icons).replace(/<\//g, "<\\/");
const page = new URL("./minna-quiz.html", import.meta.url);
const src = fs.readFileSync(page, "utf8");
const re = /^const UA = .*;$/m;
if (!re.test(src)) throw new Error("Không tìm thấy dòng const UA trong minna-quiz.html");
fs.writeFileSync(page, src.replace(re, () => `const UA = ${json};`));
console.log(`Đã ghép ${Object.keys(icons).length} icon (${Object.keys(icons).join(", ")}), ${(json.length / 1024).toFixed(1)} KB`);
