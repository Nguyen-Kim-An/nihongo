-- Ghi chú buổi học — chạy một lần trong Supabase: SQL Editor → New query → dán toàn bộ file → Run.
-- Học viên: chỉ xem (không cần đăng nhập). Giáo viên: tài khoản hanghang@example.com được thêm/sửa/xoá.
-- Nếu đổi tên đăng nhập giáo viên, sửa email trong hàm is_teacher() bên dưới và trong notes-config.js.

-- 1. Bảng buổi học và bài trong buổi
create table if not exists public.sessions (
  id          uuid primary key default gen_random_uuid(),
  date        date not null default current_date,
  title       text not null default '',
  created_at  timestamptz not null default now()
);

create table if not exists public.notes (
  id           uuid primary key default gen_random_uuid(),
  session_id   uuid not null references public.sessions(id) on delete cascade,
  position     int  not null default 1,
  title        text not null default '',
  content      jsonb not null default '{}'::jsonb,
  content_text text not null default '',
  updated_at   timestamptz not null default now()
);
create index if not exists notes_session_idx on public.notes (session_id, position);
create index if not exists sessions_date_idx on public.sessions (date, created_at);

-- 2. Ai là giáo viên: đúng một tài khoản
create or replace function public.is_teacher() returns boolean
language sql stable as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'hanghang@example.com'
$$;

-- 3. Phân quyền theo dòng: ai cũng đọc được, chỉ giáo viên được ghi
alter table public.sessions enable row level security;
alter table public.notes    enable row level security;

drop policy if exists "sessions: ai cũng xem"      on public.sessions;
drop policy if exists "sessions: giáo viên ghi"    on public.sessions;
drop policy if exists "notes: ai cũng xem"         on public.notes;
drop policy if exists "notes: giáo viên ghi"       on public.notes;

create policy "sessions: ai cũng xem"   on public.sessions for select using (true);
create policy "sessions: giáo viên ghi" on public.sessions for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());
create policy "notes: ai cũng xem"      on public.notes for select using (true);
create policy "notes: giáo viên ghi"    on public.notes for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

-- 3b. Cấp quyền bảng cho Data API (project mới không tự cấp; RLS ở trên vẫn quyết định ai được ghi)
grant usage on schema public to anon, authenticated;
grant select on public.sessions, public.notes to anon, authenticated;
grant insert, update, delete on public.sessions, public.notes to authenticated;
grant execute on function public.is_teacher() to anon, authenticated;

-- 4. Cập nhật tức thời cho học viên đang mở trang
do $$ begin
  alter publication supabase_realtime add table public.sessions, public.notes;
exception when duplicate_object then null; end $$;

-- 5. Kho ảnh (ảnh đã được nén trên trình duyệt trước khi tải lên)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('note-images', 'note-images', true, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

drop policy if exists "ảnh: ai cũng xem"         on storage.objects;
drop policy if exists "ảnh: giáo viên tải lên"   on storage.objects;
drop policy if exists "ảnh: giáo viên xoá"       on storage.objects;

create policy "ảnh: ai cũng xem"       on storage.objects for select using (bucket_id = 'note-images');
create policy "ảnh: giáo viên tải lên" on storage.objects for insert to authenticated
  with check (bucket_id = 'note-images' and public.is_teacher());
create policy "ảnh: giáo viên xoá"     on storage.objects for delete to authenticated
  using (bucket_id = 'note-images' and public.is_teacher());
