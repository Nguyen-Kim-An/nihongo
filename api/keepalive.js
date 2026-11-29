// Giữ project Supabase (gói miễn phí) luôn hoạt động.
// Supabase tự tạm dừng project sau 7 ngày không có truy cập. Vercel Cron gọi hàm này mỗi ngày
// (xem vercel.json); hàm đọc thử 1 dòng trong bảng sessions — chỉ đọc, không sửa dữ liệu.
// Mở https://nihongo-4mij.vercel.app/api/keepalive để tự kiểm tra bất cứ lúc nào.

// Hai giá trị công khai, giống notes-config.js (có thể ghi đè bằng biến môi trường trên Vercel).
const SUPABASE_URL = process.env.SUPABASE_URL || "https://ddrkmctsmgwwysztfnix.supabase.co";
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || "sb_publishable_oKQ55OtiBqRvPqeMu7ONAw_gGGF_bRu";

module.exports = async (req, res) => {
  const started = Date.now();
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/sessions?select=id&limit=1`, {
      headers: { apikey: SUPABASE_KEY, Accept: "application/json" },
    });
    const body = await r.text();
    const ok = r.ok;
    res.statusCode = ok ? 200 : 502;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify({
      ok,
      supabase_status: r.status,
      note: ok ? "Supabase đang hoạt động." : "Supabase trả lỗi — có thể project đang tạm dừng: vào supabase.com bấm Restore.",
      detail: ok ? undefined : body.slice(0, 300),
      ms: Date.now() - started,
      at: new Date().toISOString(),
    }));
  } catch (e) {
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ ok: false, note: "Không gọi được Supabase.", detail: String(e && e.message || e), at: new Date().toISOString() }));
  }
};
