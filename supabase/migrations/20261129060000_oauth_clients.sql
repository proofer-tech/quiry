-- MCP OAuth 1/2: 동적 클라이언트 등록(RFC 7591). 서비스 키로만 읽고 쓴다.
-- 운영 DB 에는 사람이 승인한 뒤 적용한다.
create table if not exists public.oauth_clients (
  client_id uuid primary key default gen_random_uuid(),
  client_name text,
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);
alter table public.oauth_clients enable row level security; -- 정책 없음
