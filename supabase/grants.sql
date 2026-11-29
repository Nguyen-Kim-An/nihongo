-- Cấp quyền truy cập bảng cho Data API (project Supabase mới không tự cấp).
-- Chạy một lần: SQL Editor → New query → dán đoạn này → Run.
-- Ai được sửa dòng nào vẫn do các quy tắc RLS trong setup.sql quyết định (chỉ giáo viên được ghi).
grant usage on schema public to anon, authenticated;
grant select on public.sessions, public.notes to anon, authenticated;
grant insert, update, delete on public.sessions, public.notes to authenticated;
grant execute on function public.is_teacher() to anon, authenticated;
