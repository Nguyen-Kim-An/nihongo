// Kiểm tra câu tập đọc (doc-cau.txt) đã phủ hết các cách đọc On/Kun của từng chữ trong từng bài chưa.
// Chạy:  node kanji/check-readings.mjs        (in ra các cách đọc còn thiếu)
// Mỗi cách đọc được tính là "đã có" khi một từ gạch chân chứa chữ đó và cách đọc của từ chứa âm đó
// (kể cả biến âm: か→が, は→ば/ぱ, và âm cuối thành っ như がく→がっ).
import fs from "fs";

const here = new URL("./", import.meta.url);
const read = f => fs.readFileSync(new URL(f, here), "utf8").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
const toHira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const VOICE = { か: "が", き: "ぎ", く: "ぐ", け: "げ", こ: "ご", さ: "ざ", し: "じ", す: "ず", せ: "ぜ", そ: "ぞ", た: "だ", ち: "ぢ", つ: "づ", て: "で", と: "ど", は: "ば", ひ: "び", ふ: "ぶ", へ: "べ", ほ: "ぼ" };
const SEMI = { は: "ぱ", ひ: "ぴ", ふ: "ぷ", へ: "ぺ", ほ: "ぽ" };
function variants(r) {
  const out = new Set([r]);
  const f = r[0];
  if (VOICE[f]) out.add(VOICE[f] + r.slice(1));
  if (SEMI[f]) out.add(SEMI[f] + r.slice(1));
  for (const v of [...out]) if (v.length >= 2 && /[くちつき]$/.test(v)) out.add(v.slice(0, -1) + "っ");
  return [...out];
}

// kanji theo bài: [chữ, [cách đọc…]]
export function lessons() {
  const L = new Map(); let g = null;
  for (const f of ["kanji-n5.txt", "kanji-n4.txt"]) for (const t of read(f)) {
    if (t.startsWith("#")) { g = t.split(" ").slice(1, 3).join(" "); L.set(g, []); continue; }
    const [k, , , on, kun] = t.split("|");
    const rs = [];
    for (const o of (on || "").split("・").filter(Boolean)) rs.push({ kind: "On", r: toHira(o) });
    for (const u of (kun || "").split("・").filter(Boolean)) rs.push({ kind: "Kun", r: u.replace(/\(.*?\)/g, "").replace(/[-‐]/g, ""), full: u });
    L.get(g).push({ k, rs });
  }
  return L;
}
export function sentences() {
  const S = new Map(); let g = null;
  for (const t of read("doc-cau.txt")) {
    if (t.startsWith("#")) { const m = t.match(/^# (N[45] [\d-]+)$/); if (m) { g = m[1]; S.set(g, []); } continue; }
    for (const m of t.matchAll(/\{([^{}|]+)\|([^{}|]+)\}/g)) S.get(g).push({ w: m[1], r: m[2].split("/").map(x => x.trim()) });
  }
  return S;
}
// Cách đọc có trong bảng Joyo nhưng gần như không gặp ở trình độ sơ cấp (không có từ thông dụng để đặt câu).
export const RARE = { "貝": ["ばい"], "今": ["きん"], "何": ["か"], "夕": ["せき"], "社": ["やしろ"], "図": ["はか"], "公": ["おおやけ"], "室": ["むろ"], "奥": ["おう"] };
export function missing() {
  const L = lessons(), S = sentences(), out = [];
  // mọi từ gạch chân trong cả bộ câu (một cách đọc có thể được phủ ở bài khác)
  const allTargets = [...S.values()].flat();
  for (const [g, ks] of L) for (const { k, rs } of ks) for (const x of rs) {
    if ((RARE[k] || []).includes(x.r)) continue;
    const hit = t => t.w.includes(k) && t.r.some(r => variants(x.r).some(v => r.includes(v)));
    if (!(S.get(g) || []).some(hit)) out.push({ g, k, kind: x.kind, r: x.r, full: x.full, elsewhere: allTargets.some(hit) });
  }
  return out;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1].endsWith("check-readings.mjs")) {
  const m = missing();
  const byG = new Map(); for (const x of m) (byG.get(x.g) || byG.set(x.g, []).get(x.g)).push(x);
  let total = 0; for (const ks of lessons().values()) for (const k of ks) total += k.rs.length;
  for (const [g, xs] of byG) console.log(`${g}: ${xs.map(x => `${x.k}(${x.kind} ${x.full || x.r}${x.elsewhere ? "*" : ""})`).join(" ")}`);
  console.log(`\nCòn thiếu ${m.length}/${total} cách đọc trong bài của chúng (* = đã có ở bài khác).`);
}
