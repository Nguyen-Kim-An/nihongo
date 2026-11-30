-- Đồng bộ tiến độ học giữa các máy — chạy một lần: Supabase → SQL Editor → New query → dán toàn bộ file → Run.
--
-- Mỗi người học có một "mã đồng bộ" ngẫu nhiên (16 ký tự) tạo trên trình duyệt. Máy chủ chỉ lưu
-- bản băm SHA-256 của mã, không lưu mã gốc. Không ai đọc/ghi bảng trực tiếp được; mọi thao tác
-- đi qua hai hàm sync_pull / sync_push và phải đưa đúng mã.
-- Dữ liệu lưu: thời gian học, thẻ ôn SRS, tiến độ bài, điểm bộ đề, chỗ đánh dấu, câu sai, luyện chia động từ.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.progress_sync (
  code_hash  text primary key,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.progress_sync enable row level security;   -- không có policy nào: không đọc/ghi trực tiếp được
revoke all on table public.progress_sync from anon, authenticated;

create or replace function public.sync_pull(p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r public.progress_sync;
begin
  if char_length(coalesce(p_code, '')) < 16 then raise exception 'Mã đồng bộ không hợp lệ.'; end if;
  select * into r from public.progress_sync where code_hash = encode(digest(p_code, 'sha256'), 'hex');
  if not found then return null; end if;
  return jsonb_build_object('data', r.data, 'updated_at', r.updated_at);
end $$;

create or replace function public.sync_push(p_code text, p_data jsonb) returns timestamptz
language plpgsql security definer set search_path = public, extensions as $$
declare t timestamptz;
begin
  if char_length(coalesce(p_code, '')) < 16 then raise exception 'Mã đồng bộ không hợp lệ.'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Dữ liệu không hợp lệ.'; end if;
  if pg_column_size(p_data) > 2000000 then raise exception 'Dữ liệu quá lớn.'; end if;
  insert into public.progress_sync (code_hash, data, updated_at)
  values (encode(digest(p_code, 'sha256'), 'hex'), p_data, now())
  on conflict (code_hash) do update set data = excluded.data, updated_at = now()
  returning updated_at into t;
  return t;
end $$;

grant execute on function public.sync_pull(text), public.sync_push(text, jsonb) to anon, authenticated;
