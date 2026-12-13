-- 고객사 도메인을 SES identity 로 인증하는 표. 도메인은 전체 워크스페이스에서 유일하다.
-- 나중에 send_senders 가 이 표의 id 를 가리킨다. 아래 workspaces 컬럼은 null 이 기본이라 기존 발송 동작은 바뀌지 않는다.
create table if not exists public.send_mail_domains (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  domain text not null,
  status text not null default 'pending' check (status in ('pending','verified','failed')),
  dkim_status text,
  mail_from_status text,
  dns_records jsonb not null default '[]'::jsonb,
  verified_at timestamptz,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint send_mail_domains_domain_key unique (domain),
  constraint send_mail_domains_ws_id_key unique (workspace_id, id)
);
create index if not exists send_mail_domains_ws_idx on public.send_mail_domains (workspace_id);
alter table public.send_mail_domains enable row level security;

-- 워크스페이스가 센드에 쓸 도메인과 보내는 주소 앞부분(예: hello). null 이면 기존 공용 발신을 쓴다.
alter table public.workspaces
  add column if not exists send_domain_id uuid references public.send_mail_domains(id) on delete set null,
  add column if not exists send_from_local text;
