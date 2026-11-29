-- MCP OAuth CIMD: client_id 가 https URL 인 클라이언트를 이 행에 대응시킨다(내부 키는 그대로 uuid).
-- 운영 DB 에는 사람이 승인한 뒤 적용한다.
alter table public.oauth_clients add column if not exists client_uri text unique;
alter table public.oauth_clients add column if not exists fetched_at timestamptz;
