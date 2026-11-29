# Kế hoạch: Ghi chú buổi học (giáo viên soạn, học viên xem)

> Trạng thái: **bản kế hoạch, chưa làm**. Cần bạn chốt các câu hỏi ở mục 9 trước khi bắt đầu.

---

## 1. Mục tiêu

- **Giáo viên** mở trang, chọn hoặc tạo **buổi học**, trong mỗi buổi tạo **một hoặc nhiều bài**, rồi gõ ghi chú trong một trình soạn thảo giống Google Docs. Ghi chú **tự lưu**, không cần bấm nút.
- **Học viên** mở trang là thấy ngay **buổi của hôm nay** (hoặc buổi gần nhất), dò lại theo thứ tự `Buổi 1 · Bài 1`, `Buổi 1 · Bài 2`, …, `Buổi n · Bài 1`.
- Giao diện dễ nhìn, dễ thao tác, dùng được trên điện thoại.

---

## 2. Vì sao cần thêm “máy chủ lưu dữ liệu”

Trang hiện tại là **trang tĩnh**: mọi dữ liệu (câu sai, giờ học, streak) chỉ nằm trong trình duyệt của từng người.

Ghi chú buổi học thì khác: **giáo viên viết trên máy của giáo viên, học viên đọc trên máy của học viên**. Vì vậy cần:

1. **Một cơ sở dữ liệu dùng chung** để cả hai cùng đọc/ghi.
2. **Đăng nhập cho giáo viên**, để chỉ giáo viên được sửa; học viên chỉ được xem.

---

## 3. Đề xuất kỹ thuật

| Phần | Chọn | Lý do |
|---|---|---|
| Lưu trữ + đăng nhập | **Supabase** (gói miễn phí) | Có sẵn cơ sở dữ liệu Postgres, đăng nhập bằng email, phân quyền theo dòng (RLS), cập nhật tức thời (Realtime). Dùng thẳng từ trang tĩnh, không cần viết máy chủ riêng. Gói miễn phí 500 MB, dư cho ghi chú chữ. |
| Trình soạn thảo | **TipTap** (nền ProseMirror) | Giống Google Docs: tiêu đề, đậm/nghiêng/gạch chân, màu chữ, tô nền, danh sách, bảng, trích dẫn, chèn ảnh; gõ tiếng Nhật (IME) ổn định. |
| Lưu nội dung | JSON của TipTap + bản chữ thuần để tìm kiếm | Giữ nguyên định dạng, vẫn tìm kiếm được. |
| Hosting | Giữ **Vercel** như hiện tại | Không đổi gì; chỉ thêm 2 biến môi trường của Supabase. |

**Phương án khác đã cân nhắc:**
- *Firebase*: tương đương, nhưng dữ liệu dạng tài liệu khó truy vấn “buổi theo ngày” hơn Postgres.
- *Mỗi buổi một link Google Docs*: nhanh nhất (không cần lập trình), nhưng phải tự quản lý link, không tự đánh số buổi, không tìm kiếm chung được. Có thể dùng tạm trong lúc chờ làm bản chính.

> ⚠️ Bản **Artifact trên Claude** không kết nối được Supabase (trang Artifact chặn gọi ra máy chủ ngoài). Tính năng ghi chú **chỉ chạy trên bản Vercel**. Các tab ôn tập khác vẫn chạy ở cả hai nơi.

---

## 4. Mô hình dữ liệu

```
sessions (buổi học)
  id            uuid
  date          date          -- ngày học, mặc định là hôm nay
  title         text          -- tuỳ chọn, ví dụ "Ôn bài 14–15"
  created_at    timestamptz

notes (bài trong buổi)
  id            uuid
  session_id    uuid → sessions.id
  position      int           -- Bài 1, Bài 2… trong buổi
  title         text          -- ví dụ "Thể て", "Kanji chương 3"
  content       jsonb         -- nội dung TipTap
  content_text  text          -- chữ thuần, để tìm kiếm
  updated_at    timestamptz
  updated_by    uuid

teachers (ai được sửa)
  user_id       uuid → tài khoản đăng nhập
```

**Cách đánh số buổi (“tự detect”):**
- Số buổi **không lưu cứng** mà **tính khi hiển thị**: xếp các buổi theo `date` (cùng ngày thì theo giờ tạo) → buổi sớm nhất là **Buổi 1**.
  - Ưu điểm: giáo viên tạo bù một buổi cho ngày cũ thì số buổi tự xếp lại đúng thứ tự.
- Khi học viên mở trang:
  1. Có buổi **hôm nay** → mở buổi đó, bài 1.
  2. Không có → mở **buổi gần nhất** trước hôm nay.
- Khi giáo viên bấm **“+ Buổi mới”**: ngày mặc định là hôm nay; nếu hôm nay đã có buổi thì hỏi “Mở buổi hôm nay hay tạo thêm buổi?”.

---

## 5. Giao diện

Thêm một tab mới **“Ghi chú buổi học”**, dùng chung thanh công cụ như các tab khác.

**Máy tính (giáo viên):**

```
┌───────────────────────────────────────────────────────────────────┐
│ Lý thuyết  Từ vựng  …  Ghi chú buổi học                            │
├───────────────────────────────────────────────────────────────────┤
│ [Tìm trong ghi chú…]                       [+ Buổi mới]  Đã lưu ✓ │
├──────────────────┬────────────────────────────────────────────────┤
│ THÁNG 12/2026    │  Buổi 5 · Thứ Tư 03/12/2026                     │
│ ● Buổi 5  03/12  │  ┌ Bài 1: Thể て ┐ ┌ Bài 2: Kanji ┐ [+ Thêm bài] │
│   2 bài   (hôm nay)│ ─────────────────────────────────────────────  │
│   Buổi 4  01/12  │  H1 H2 | B I U | 🎨 | • 1. | ⊞ | 🖼 | ↶ ↷     │
│   3 bài          │  ─────────────────────────────────────────────  │
│ THÁNG 11/2026    │                                                 │
│   Buổi 3  29/11  │   (nội dung ghi chú, gõ như Google Docs)        │
│   Buổi 2  27/11  │                                                 │
│   Buổi 1  25/11  │                                                 │
├──────────────────┴────────────────────────────────────────────────┤
│ ‹ Buổi 4                                                 Buổi 6 › │
└───────────────────────────────────────────────────────────────────┘
```

- **Cột trái:** danh sách buổi nhóm theo tháng, buổi hôm nay có chấm đánh dấu, mỗi dòng ghi số bài.
- **Khu chính:** tiêu đề buổi; các bài là **tab ngang** (kéo để đổi thứ tự, bấm đúp để đổi tên); thanh định dạng **dính trên cùng** khi cuộn.
- **Trạng thái lưu** ở góc phải: “Đang lưu…” → “Đã lưu lúc 14:32”; mất mạng thì “Chưa lưu – sẽ thử lại”.
- Nút **‹ Buổi trước / Buổi sau ›** ở cuối trang.

**Học viên:** cùng bố cục nhưng **không có thanh định dạng**, chữ to hơn, chỉ đọc. Có nút nghe phát âm cho đoạn chữ Nhật được chọn (dùng lại chức năng đọc sẵn có).

**Điện thoại:** cột trái thu thành ô chọn “Buổi 5 · 03/12 ▾”; tab bài cuộn ngang; thanh định dạng rút gọn còn các nút hay dùng.

---

## 6. Tự lưu và an toàn dữ liệu

- Lưu sau **1 giây** kể từ lần gõ cuối, và lưu ngay khi rời trang hoặc đổi bài.
- Nếu mất mạng: giữ bản nháp trong trình duyệt, tự gửi lại khi có mạng.
- (Tuỳ chọn) Lưu **phiên bản** mỗi 10 phút để khôi phục khi lỡ xoá.
- Học viên đang mở trang sẽ thấy nội dung **cập nhật ngay** khi giáo viên sửa (Supabase Realtime).

---

## 7. Phân quyền

- **Giáo viên:** đăng nhập bằng **link gửi qua email** (không cần mật khẩu). Chỉ email nằm trong bảng `teachers` mới tạo/sửa/xoá được.
- **Học viên:** hai lựa chọn (bạn chốt ở mục 9):
  - **A. Ai có link Vercel đều xem được** (đơn giản nhất).
  - **B. Phải đăng nhập mới xem** (riêng tư hơn).
- Quyền được khoá ở **phía cơ sở dữ liệu** (RLS), không chỉ ẩn nút trên giao diện.

---

## 8. Các bước triển khai

| Giai đoạn | Việc | Kết quả kiểm tra được |
|---|---|---|
| 1. Chuẩn bị | Tạo project Supabase, bảng, quy tắc RLS, tài khoản giáo viên | Giáo viên đăng nhập được; học viên không sửa được |
| 2. Khung buổi/bài | Tab “Ghi chú buổi học”, danh sách buổi, tạo buổi, thêm/đổi tên/sắp xếp/xoá bài, tự mở buổi hôm nay | Tạo 3 buổi, mỗi buổi 2 bài; số buổi tự đúng |
| 3. Trình soạn thảo | TipTap + thanh định dạng + tự lưu + trạng thái lưu | Gõ, tắt trang, mở lại vẫn còn |
| 4. Chế độ học viên | Chế độ chỉ đọc, ‹ buổi trước/sau ›, cập nhật tức thời | Hai máy: giáo viên gõ, học viên thấy ngay |
| 5. Hoàn thiện | Tìm kiếm, chèn ảnh, phiên bản, giao diện điện thoại | Tìm được chữ trong mọi buổi; xem tốt trên điện thoại |

Mỗi giai đoạn sẽ commit riêng để dễ kiểm tra và quay lại.

---

## 9. Cần bạn chốt trước khi làm

1. **Học viên xem ghi chú** có cần đăng nhập không? (A. ai có link cũng xem / B. phải đăng nhập)
2. Có **một giáo viên** hay **nhiều giáo viên** cùng sửa?
3. Có cần **chèn ảnh** (chụp bảng, sách) vào ghi chú không? (cần thêm kho lưu ảnh của Supabase)
4. Số buổi: **tự đánh theo ngày** như mục 4, hay giáo viên **tự đặt số buổi**?
5. Bạn có sẵn sàng **tạo tài khoản Supabase** không? Sau khi tạo project, bạn chỉ cần gửi **Project URL** và **anon public key** (hai giá trị này được phép để công khai trên trang). **Không gửi `service_role` key.**
