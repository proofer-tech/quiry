-- llms.txt 와 매뉴얼 원문(.md) 읽기 기록(티켓 67494cba). 멱등. 운영 DB 에는 사람이 적용한다.
-- 원본 IP 칸은 없다. 서버(service role)만 쓰고 읽는다.
create table if not exists public.ai_reads (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  host text not null,
  path text not null,
  user_agent text,
  referer text,
  ai_kind text not null default 'other'
);
create index if not exists ai_reads_at_idx on public.ai_reads (at desc);
alter table public.ai_reads enable row level security;
revoke all on public.ai_reads from anon, authenticated;
