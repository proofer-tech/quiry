-- MCP OAuth: 사전 등록 클라이언트("자체 OAuth 클라이언트 사용"). 시크릿은 해시로만 저장한다.
-- workspace_id 가 있으면 그 워크스페이스에만 연결할 수 있다. 운영 DB 에는 사람이 승인한 뒤 적용한다.
alter table public.oauth_clients
  add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade,
  add column if not exists client_secret_hash text,
  add column if not exists created_by uuid references public.accounts(id) on delete set null,
  add column if not exists revoked_at timestamptz;
