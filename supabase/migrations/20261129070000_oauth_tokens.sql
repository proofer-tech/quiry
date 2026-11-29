-- MCP OAuth 2/2: 인가 코드와 OAuth 토큰. 값은 해시로만 저장하고 서비스 키로만 읽고 쓴다.
-- 운영 DB 에는 사람이 승인한 뒤 적용한다.
create table if not exists public.oauth_codes (
  code_hash text primary key,
  client_id uuid not null references public.oauth_clients(client_id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  permission_keys text[] not null,
  expires_at timestamptz not null,
  used_at timestamptz
);
alter table public.oauth_codes enable row level security; -- 정책 없음

create table if not exists public.oauth_tokens (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.oauth_clients(client_id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  permission_keys text[] not null,
  access_hash text not null unique,
  access_expires_at timestamptz not null,
  refresh_hash text not null unique,
  refresh_expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists oauth_tokens_ws on public.oauth_tokens (workspace_id, created_at desc);
alter table public.oauth_tokens enable row level security; -- 정책 없음
