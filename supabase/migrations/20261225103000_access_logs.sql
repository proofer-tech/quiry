-- 접속 기록(통신비밀보호법 시행령: 3개월 이상 보관). 기록은 src/lib/access-log.ts, 3개월 지난 행은 runPurge 가 지운다.
-- 정책을 만들지 않아 service role 만 읽고 쓴다.
create table if not exists public.access_logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  method text,
  path text check (length(path) <= 200),
  ip text,
  user_agent text check (length(user_agent) <= 300),
  status int,
  account_id uuid,
  workspace_id uuid,
  visitor_id text
);
create index if not exists access_logs_at_idx on public.access_logs (at);
alter table public.access_logs enable row level security;
revoke all on public.access_logs from anon, authenticated;
revoke all on sequence public.access_logs_id_seq from anon, authenticated;
