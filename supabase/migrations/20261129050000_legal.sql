-- 약관 동의 기록과 고객사 개인정보 처리방침 주소. 운영 DB 에는 사람이 승인한 뒤 적용한다.
-- 동의 기록은 계정마다, 문서(terms, dpa)와 판마다 한 번이다. 가입 때는 workspace_id 가 비고, 기존 계정이 콘솔에서 동의하면 그 워크스페이스가 들어간다.
create table if not exists public.terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete set null,
  doc text not null check (doc in ('terms', 'dpa')),
  edition text not null,
  accepted_at timestamptz not null default now(),
  unique (account_id, doc, edition)
);
create index if not exists terms_acceptances_ws_idx on public.terms_acceptances (workspace_id, accepted_at desc);
-- 다른 테이블처럼 정책 없이 막고 앱 서버만 접근한다
alter table public.terms_acceptances enable row level security;

alter table public.workspaces add column if not exists privacy_url text
  check (privacy_url is null or (privacy_url ~ '^https://[^[:space:]]+$' and length(privacy_url) <= 500));
