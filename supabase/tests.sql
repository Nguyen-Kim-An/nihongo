-- Bài kiểm tra — chạy một lần trong Supabase: SQL Editor → New query → dán toàn bộ file → Run.
-- Cần chạy setup.sql trước (file đó tạo hàm is_teacher()).
--
-- Thiết kế:
--   tests        đề bài (câu hỏi, số điểm) — học sinh đọc được khi bài đang mở
--   test_keys    đáp án — CHỈ giáo viên đọc được, học sinh không xem trước được
--   submissions  bài làm — học sinh không đọc/ghi trực tiếp; chỉ đi qua các hàm bên dưới
--   start_attempt / submit_attempt / get_attempt   hàm chạy trên máy chủ: kiểm tra bài đang mở,
--   chấm điểm bằng đáp án trong test_keys, rồi mới trả điểm + đáp án cho học sinh.

-- 1. Bảng
create table if not exists public.tests (
  id          uuid primary key default gen_random_uuid(),
  title       text not null default '',
  description text not null default '',
  time_limit  int check (time_limit is null or time_limit between 1 and 600),   -- phút; null = không giới hạn
  is_open     boolean not null default false,
  questions   jsonb not null default '[]'::jsonb,   -- phần công khai: đề, lựa chọn, số điểm (không có đáp án)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.test_keys (
  test_id uuid primary key references public.tests(id) on delete cascade,
  key     jsonb not null default '{}'::jsonb       -- { mã câu: đáp án + điểm }
);

create table if not exists public.submissions (
  id           uuid primary key default gen_random_uuid(),
  test_id      uuid not null references public.tests(id) on delete cascade,
  student_name text not null check (char_length(student_name) between 1 and 80),
  answers      jsonb not null default '{}'::jsonb,
  result       jsonb,                                -- điểm từng câu do máy chấm
  score        numeric,                              -- điểm máy chấm
  max_score    numeric,
  adjust       jsonb not null default '{}'::jsonb,   -- điểm giáo viên sửa tay { mã câu: điểm }
  final_score  numeric,                              -- điểm cuối cùng (sau khi giáo viên sửa)
  started_at   timestamptz not null default now(),
  submitted_at timestamptz,
  late         boolean not null default false
);
create index if not exists submissions_test_idx on public.submissions (test_id, submitted_at desc);

-- 2. Phân quyền theo dòng
alter table public.tests       enable row level security;
alter table public.test_keys   enable row level security;
alter table public.submissions enable row level security;

drop policy if exists "tests: xem bài đang mở"   on public.tests;
drop policy if exists "tests: giáo viên ghi"     on public.tests;
drop policy if exists "keys: chỉ giáo viên"      on public.test_keys;
drop policy if exists "bài làm: chỉ giáo viên"   on public.submissions;

create policy "tests: xem bài đang mở" on public.tests for select using (is_open or public.is_teacher());
create policy "tests: giáo viên ghi"   on public.tests for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());
create policy "keys: chỉ giáo viên"    on public.test_keys for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());
create policy "bài làm: chỉ giáo viên" on public.submissions for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());

grant usage on schema public to anon, authenticated;
grant select on public.tests to anon, authenticated;
grant insert, update, delete on public.tests to authenticated;
grant select, insert, update, delete on public.test_keys, public.submissions to authenticated;

-- 3. Chấm điểm
-- So khớp câu trả lời: bỏ khoảng trắng và dấu câu, chuẩn hoá chữ toàn/nửa độ rộng (NFKC), không phân biệt hoa thường.
create or replace function public._norm(t text) returns text
language sql immutable as $$
  select lower(regexp_replace(normalize(coalesce(t, ''), NFKC), '[[:space:]　。、.,!?「」『』]', '', 'g'))
$$;

-- key của mỗi câu:
--   chọn đáp án : { "multi": bool, "pts": { "a": 1, "c": 2 } }   (pts chỉ có các đáp án đúng)
--   điền chỗ trống: { "blanks": [ { "accept": ["学校", "がっこう"], "pts": 2 }, … ] }
--   tự luận     : { "accept": [ … ], "pts": 3 }   (accept rỗng = giáo viên chấm tay)
-- câu trả lời: chọn = ["a","c"]; điền = ["…","…"] theo thứ tự chỗ trống; tự luận = "…"
create or replace function public._grade(p_key jsonb, p_answers jsonb) returns jsonb
language plpgsql immutable as $$
declare
  qid text; k jsonb; a jsonb; earned numeric; mx numeric; pending boolean; got text; i int; b jsonb;
  detail jsonb := '{}'::jsonb; total numeric := 0; maxtotal numeric := 0; anypending boolean := false;
begin
  for qid, k in select key, value from jsonb_each(coalesce(p_key, '{}'::jsonb)) loop
    a := p_answers -> qid; earned := 0; mx := 0; pending := false;
    if jsonb_typeof(k -> 'pts') = 'object' then   -- câu chọn đáp án (tự luận cũng có pts nhưng là một số)
      select coalesce(sum(value::numeric), 0) into mx from jsonb_each_text(k -> 'pts');
      if jsonb_typeof(a) = 'array' and (coalesce((k ->> 'multi')::boolean, false) or jsonb_array_length(a) <= 1) then
        select coalesce(sum((k -> 'pts' ->> x)::numeric), 0) into earned
        from (select distinct jsonb_array_elements_text(a) as x) s where (k -> 'pts') ? x;   -- chỉ cộng, không trừ
      end if;
    elsif k ? 'blanks' then
      for i in 0 .. coalesce(jsonb_array_length(k -> 'blanks'), 0) - 1 loop
        b := k -> 'blanks' -> i;
        mx := mx + coalesce((b ->> 'pts')::numeric, 0);
        got := case when jsonb_typeof(a) = 'array' then a ->> i end;
        if public._norm(got) <> '' and exists (select 1 from jsonb_array_elements_text(coalesce(b -> 'accept', '[]'::jsonb)) acc
                                                where public._norm(acc) = public._norm(got)) then
          earned := earned + coalesce((b ->> 'pts')::numeric, 0);
        end if;
      end loop;
    else
      mx := coalesce((k ->> 'pts')::numeric, 0);
      got := case when jsonb_typeof(a) = 'string' then a #>> '{}' end;
      if coalesce(jsonb_array_length(k -> 'accept'), 0) = 0 then
        pending := true;
      elsif public._norm(got) <> '' and exists (select 1 from jsonb_array_elements_text(k -> 'accept') acc
                                                 where public._norm(acc) = public._norm(got)) then
        earned := mx;
      end if;
    end if;
    detail := detail || jsonb_build_object(qid, jsonb_build_object('earned', earned, 'max', mx, 'pending', pending));
    total := total + earned; maxtotal := maxtotal + mx; anypending := anypending or pending;
  end loop;
  return jsonb_build_object('score', total, 'max', maxtotal, 'pending', anypending, 'detail', detail);
end $$;

-- 4. Hàm cho học sinh (không cần đăng nhập)
-- Bắt đầu làm bài: ghi họ tên + giờ bắt đầu (giờ của máy chủ, dùng để tính giờ làm bài).
create or replace function public.start_attempt(p_test uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t public.tests; sid uuid; n text := btrim(coalesce(p_name, ''));
begin
  select * into t from public.tests where id = p_test;
  if not found or not t.is_open then raise exception 'Bài kiểm tra này đang đóng.'; end if;
  if char_length(n) < 1 or char_length(n) > 80 then raise exception 'Họ tên phải có từ 1 đến 80 ký tự.'; end if;
  insert into public.submissions (test_id, student_name) values (p_test, n) returning id into sid;
  return jsonb_build_object('id', sid, 'started_at', now(), 'time_limit', t.time_limit);
end $$;

-- Nộp bài: chấm bằng đáp án trong test_keys, lưu lại, trả điểm + đáp án đúng.
create or replace function public.submit_attempt(p_id uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.submissions; t public.tests; k jsonb; r jsonb; is_late boolean;
begin
  if pg_column_size(p_answers) > 200000 then raise exception 'Bài làm quá dài.'; end if;
  select * into s from public.submissions where id = p_id for update;
  if not found then raise exception 'Không tìm thấy lượt làm bài.'; end if;
  if s.submitted_at is not null then raise exception 'Bài này đã nộp rồi.'; end if;
  select * into t from public.tests where id = s.test_id;
  if not t.is_open then raise exception 'Bài kiểm tra đã đóng nên không nộp được nữa. Báo giáo viên mở lại bài.'; end if;
  select key into k from public.test_keys where test_id = t.id;
  r := public._grade(coalesce(k, '{}'::jsonb), coalesce(p_answers, '{}'::jsonb));
  is_late := t.time_limit is not null and now() > s.started_at + make_interval(mins => t.time_limit) + interval '1 minute';
  update public.submissions
     set answers = coalesce(p_answers, '{}'::jsonb), result = r, score = (r ->> 'score')::numeric, max_score = (r ->> 'max')::numeric,
         final_score = (r ->> 'score')::numeric, submitted_at = now(), late = is_late
   where id = p_id;
  return r || jsonb_build_object('key', coalesce(k, '{}'::jsonb), 'late', is_late, 'final', (r ->> 'score')::numeric, 'adjust', '{}'::jsonb);
end $$;

-- Xem lại kết quả đã nộp (học sinh giữ mã lượt làm bài trên trình duyệt của mình).
create or replace function public.get_attempt(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.submissions; t public.tests; k jsonb;
begin
  select * into s from public.submissions where id = p_id;
  if not found or s.submitted_at is null then raise exception 'Chưa có kết quả cho lượt làm bài này.'; end if;
  select * into t from public.tests where id = s.test_id;
  select key into k from public.test_keys where test_id = s.test_id;
  return coalesce(s.result, '{}'::jsonb) || jsonb_build_object(
    'key', coalesce(k, '{}'::jsonb), 'late', s.late, 'final', s.final_score, 'adjust', s.adjust, 'answers', s.answers,
    'name', s.student_name, 'submitted_at', s.submitted_at,
    'test', jsonb_build_object('id', t.id, 'title', t.title, 'description', t.description, 'questions', t.questions));
end $$;

revoke all on function public._grade(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.start_attempt(uuid, text), public.submit_attempt(uuid, jsonb), public.get_attempt(uuid) to anon, authenticated;
