-- 위젯 방문자를 /c/ 로 이어 주는 일회용 코드. 해시만 저장하고 10분 유효, 한 번 교환하면 폐기한다.
-- 서버(service role)만 읽고 쓴다. 정책이 없으면 authenticated 는 막힌다.
create table if not exists public.customer_handoffs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null default now() + interval '10 minutes',
  created_at timestamptz not null default now()
);
create index if not exists customer_handoffs_contact on public.customer_handoffs (contact_id, created_at desc);
alter table public.customer_handoffs enable row level security;
