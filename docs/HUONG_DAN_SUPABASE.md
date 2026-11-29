# Hướng dẫn kết nối Supabase cho tab “Ghi chú buổi học”

Khi chưa kết nối, tab chạy ở **chế độ thử** (ghi chú chỉ lưu trên trình duyệt đang dùng). Làm 6 bước dưới đây để giáo viên soạn trên máy mình và học viên đọc được trên máy khác.

## Bước 1 — Tạo project

1. Vào <https://supabase.com> → đăng ký / đăng nhập.
2. **New project**:
   - Name: `nihongo` (tuỳ ý)
   - Database Password: tự đặt và **lưu lại** (không cần gửi cho ai)
   - Region: **Southeast Asia (Singapore)** cho nhanh
3. Đợi khoảng 1–2 phút cho project khởi tạo xong.

## Bước 2 — Tạo bảng và phân quyền

1. Menu trái → **SQL Editor** → **New query**.
2. Mở file [`supabase/setup.sql`](../supabase/setup.sql), copy **toàn bộ**, dán vào ô truy vấn → **Run**.
3. Thấy dòng “Success. No rows returned” là xong. *(Nếu đã chạy `setup.sql` bản cũ trước ngày 29/11/2026, chạy thêm [`supabase/grants.sql`](../supabase/grants.sql) để cấp quyền đọc bảng.)* File này tạo:
   - bảng `sessions` (buổi) và `notes` (bài trong buổi);
   - quyền: **ai cũng xem**, **chỉ giáo viên được sửa**;
   - cập nhật tức thời cho học viên;
   - kho ảnh `note-images` (ảnh tối đa 2 MB; trang đã tự nén ảnh trước khi tải lên).

## Bước 3 — Tạo tài khoản giáo viên

1. Menu trái → **Authentication** → **Users** → **Add user** → **Create new user**.
2. Điền:
   - Email: `hanghang@example.com` *(đây chỉ là tên đăng nhập; không có email nào được gửi đi)*
   - Password: mật khẩu giáo viên sẽ dùng để đăng nhập (tối thiểu 8 ký tự)
   - Đánh dấu **Auto Confirm User**
3. **Create user**.

Trên trang web, giáo viên đăng nhập bằng **tên `hanghang`** và mật khẩu này.

## Bước 4 — Tắt đăng ký tự do (khuyên làm)

**Authentication** → **Sign In / Providers** (hoặc **Settings**) → tắt **Allow new users to sign up** → Save.
Dù không tắt thì người lạ cũng không sửa được ghi chú (quyền chỉ dành cho `hanghang`), nhưng tắt đi cho gọn.

## Bước 5 — Lấy 2 giá trị kết nối

Trang **Project Settings → General** không có 2 giá trị này. Lấy ở chỗ khác:

- **Project URL** — dạng `https://<Project ID>.supabase.co`. Lấy ở **Project Settings → Data API**, hoặc tự ghép từ **Project ID** ở trang General.
- **Khoá công khai** — ở **Project Settings → API Keys**, chọn một trong hai:
  - **Publishable key** (bắt đầu bằng `sb_publishable_…`), hoặc
  - tab **Legacy API Keys** → **anon public** (chuỗi dài bắt đầu bằng `eyJ…`).

Cách nhanh hơn: bấm nút **Connect** ở thanh trên cùng của dashboard, chọn mục **App Frameworks**, sẽ thấy sẵn cả URL lẫn khoá.

Hai giá trị này **được phép công khai** (quyền đã khoá ở bước 2). Gửi cho tôi, hoặc tự dán vào [`notes-config.js`](../notes-config.js):

```js
export const SUPABASE_URL = "https://abcdxyz.supabase.co";
export const SUPABASE_ANON_KEY = "eyJ...";
```

> ⚠️ **Không** gửi và **không** dán khoá **`service_role`** — khoá đó có toàn quyền và bỏ qua mọi phân quyền.
> ⚠️ **Không** gửi mật khẩu giáo viên cho tôi.

## Bước 6 — Đưa lên web

Commit và push → Vercel tự deploy. Mở <https://nihongo-4mij.vercel.app> → tab **Ghi chú buổi học**:

- Giáo viên: **Đăng nhập giáo viên** → `hanghang` + mật khẩu → **+ Buổi mới** → gõ ghi chú (tự lưu).
- Học viên: chỉ cần mở tab, buổi của hôm nay tự hiện ra.

## Lưu ý

- Gói miễn phí của Supabase **tạm dừng project nếu 7 ngày không có ai truy cập**. Để tránh việc này, trang đã có **Vercel Cron** (file `vercel.json`) tự gọi [`/api/keepalive`](https://nihongo-4mij.vercel.app/api/keepalive) **mỗi ngày lúc 10:00 sáng giờ Việt Nam**; hàm này chỉ đọc thử 1 dòng. Mở đường link đó bất cứ lúc nào để xem Supabase còn hoạt động không (`"ok": true`). Lịch sử các lần chạy xem ở Vercel → project → **Settings → Cron Jobs**. Nếu project vẫn bị tạm dừng, vào Supabase bấm **Restore project**, dữ liệu vẫn còn.
- Ghi chú trong **chế độ thử** (trước khi kết nối) chỉ nằm trên trình duyệt đã dùng thử, không tự chuyển lên Supabase.
- Bản xem trong Claude (Artifact) không mở được tab ghi chú; chỉ bản web Vercel mở được.
