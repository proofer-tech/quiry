-- 고객 목록의 검색 저장. 운영 DB 에는 사람이 적용한다.
-- 다른 테이블처럼 RLS 정책은 두지 않고(앱 서버만 secret key 로 접근) 서버 코드가 workspace_id 와 account_id 로 범위를 묶는다.
create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null,
  name text not null check (char_length(name) between 1 and 60),
  query text not null default '' check (char_length(query) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists saved_searches_scope_idx on public.saved_searches (workspace_id, account_id, created_at desc);
alter table public.saved_searches enable row level security;
