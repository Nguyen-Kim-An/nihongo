// Tạo index.html (trang đầy đủ cho Vercel) từ minna-quiz.html.
// Chạy lại sau mỗi lần minna-quiz.html thay đổi:  node build-index.mjs
import fs from "fs";

const src = fs.readFileSync(new URL("./minna-quiz.html", import.meta.url), "utf8");
const cut = src.indexOf('<div class="wrap">');
if (cut < 0) throw new Error('Không tìm thấy <div class="wrap"> trong minna-quiz.html');

const head = src.slice(0, cut).trim();
const body = src.slice(cut).trim();

const page = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>
:root { color-scheme: light; padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); }
body { margin: 0; font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
img { max-width: 100%; }
[hidden] { display: none !important; }
</style>
${head}
</head>
<body>
${body}
</body>
</html>
`;
fs.writeFileSync(new URL("./index.html", import.meta.url), page);
console.log("Đã tạo index.html (" + page.length + " ký tự)");
