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

## Bài kiểm tra (tab **Kiểm tra**)

Chạy thêm **một lần**: Supabase → **SQL Editor** → **New query** → dán toàn bộ file [`supabase/tests.sql`](../supabase/tests.sql) → **Run**. (Cần chạy `setup.sql` trước, vì file đó tạo hàm `is_teacher()`.)

File này tạo:

- `tests`: đề bài. Học sinh chỉ đọc được bài **đang mở**.
- `test_keys`: đáp án. **Chỉ giáo viên** đọc được, học sinh không xem trước được.
- `submissions`: bài làm (họ tên, câu trả lời, điểm). Chỉ giáo viên xem được.
- Ba hàm `start_attempt`, `submit_attempt`, `get_attempt`: học sinh bắt đầu, nộp và xem lại bài qua các hàm này. Điểm được chấm **trên máy chủ** bằng bảng đáp án, rồi mới trả điểm và đáp án đúng cho học sinh.

Cách dùng:

- **Giáo viên:**
  1. Đăng nhập (`hanghang`), bấm **+ Bài kiểm tra mới**.
  2. Thêm câu: chọn đáp án (A–E, một hoặc nhiều đáp án đúng, mỗi đáp án đúng một số điểm), điền chỗ trống (gõ `___` ở chỗ cần điền), hoặc tự luận.
  3. Bấm **Lưu đề**, rồi **Mở bài**.
  4. Khi hết giờ, bấm **Đóng bài**: học sinh không nộp được nữa.
  5. Vào **Kết quả** để xem điểm, sửa điểm câu tự luận và tải bảng điểm CSV.
- **Học sinh:** mở tab **Kiểm tra**, chọn bài, điền họ tên, làm bài, nộp. Điểm và đáp án đúng hiện ngay. Bài đã làm được lưu trên máy để mở lại xem điểm, kể cả điểm giáo viên sửa sau.
- **Chấm điểm:** câu điền và câu tự luận được so khớp mà không phân biệt khoảng trắng, dấu câu, chữ hoa/thường hay chữ toàn/nửa độ rộng. Nhiều đáp án chấp nhận thì ngăn bằng dấu `;`. Câu tự luận không có đáp án mẫu sẽ chờ giáo viên chấm tay.
- **Lưu ý:** học sinh không đăng nhập, nên một người có thể làm lại bằng tên khác sau khi đã xem đáp án. Giáo viên thấy mọi lượt làm, kèm giờ nộp, trong phần **Kết quả**.

## Đồng bộ tiến độ giữa các máy (nút **Đồng bộ** trên thanh học hôm nay)

Chạy thêm **một lần**: Supabase → **SQL Editor** → **New query** → dán toàn bộ file [`supabase/sync.sql`](../supabase/sync.sql) → **Run**.

- Máy đầu tiên: bấm **Đồng bộ** → **Tạo mã đồng bộ**. Trang hiện một mã 16 ký tự, ví dụ `ABCD-EFGH-JKLM-NPQR`.
- Các máy khác: bấm **Đồng bộ**, nhập mã đó, rồi bấm **Kết nối**.
- Những gì được đồng bộ: thời gian học và chuỗi ngày, thẻ ôn SRS, tiến độ bài, điểm bộ đề, chỗ đánh dấu, câu sai, tỉ lệ đúng khi luyện chia động từ.
- Cách gộp: dữ liệu của các máy được **gộp lại**, không ghi đè nhau. Mỗi ngày lấy số phút lớn hơn, mỗi thẻ SRS lấy lần ôn mới hơn, điểm lấy mức cao nhất. Trang tự đồng bộ khi mở và khoảng nửa phút sau mỗi lần học.
- Bảo mật: máy chủ chỉ lưu bản băm SHA-256 của mã. Không ai đọc được bảng trực tiếp; muốn đọc hay ghi phải đưa đúng mã. **Giữ kín mã**, vì ai có mã đều xem và sửa được tiến độ.
