// Cấu hình kết nối Supabase cho tab "Ghi chú buổi học".
// Để trống URL/KEY thì trang chạy ở CHẾ ĐỘ THỬ: ghi chú chỉ lưu trên trình duyệt này.
// Hai giá trị dưới đây lấy ở Supabase → Project Settings → API. Chúng được phép để công khai.
// TUYỆT ĐỐI không dán "service_role" key vào đây.
export const SUPABASE_URL = "https://ddrkmctsmgwwysztfnix.supabase.co";   // chỉ địa chỉ gốc, không thêm /rest/v1
export const SUPABASE_ANON_KEY = "sb_publishable_oKQ55OtiBqRvPqeMu7ONAw_gGGF_bRu";   // publishable key (hoặc anon public), được phép công khai

// Giáo viên đăng nhập bằng tên này + mật khẩu. Tài khoản trên Supabase là <tên>@<miền> bên dưới.
export const TEACHER_USERNAME = "hanghang";
export const TEACHER_EMAIL_DOMAIN = "example.com";
