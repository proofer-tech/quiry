-- Claude 연결(MCP OAuth)을 API 토큰 하나에 묶는다(2026-12-02 임한솔 결정).
-- 연결의 권한 = 그 토큰의 지금 권한 ∩ 연결한 계정의 지금 권한이라서, 연결마다 권한 키를 따로 저장하지 않는다.
-- 운영 DB 에는 코드보다 먼저 적용한다.

alter table public.oauth_codes add column if not exists api_token_id uuid references public.api_tokens(id);
alter table public.oauth_tokens add column if not exists api_token_id uuid references public.api_tokens(id);
comment on column public.oauth_codes.api_token_id is '이 코드로 연결할 API 토큰. 동의 화면에서 고른다';
comment on column public.oauth_tokens.api_token_id is '이 연결이 가리키는 API 토큰. 권한은 이 토큰의 지금 권한을 따르고, 토큰이 폐기되면 연결도 못 쓴다';
create index if not exists oauth_tokens_api_token on public.oauth_tokens (api_token_id) where revoked_at is null;

-- permission_keys 는 더 쓰지 않는다. 지우지 않고 null 을 허용한다(예전 연결 기록과 활동 기록을 읽을 때 남겨 둔다)
alter table public.oauth_codes alter column permission_keys drop not null;
alter table public.oauth_tokens alter column permission_keys drop not null;
comment on column public.oauth_codes.permission_keys is '더 쓰지 않는다(예전 값). 권한은 api_token_id 의 토큰이 정한다';
comment on column public.oauth_tokens.permission_keys is '더 쓰지 않는다(예전 값). 권한은 api_token_id 의 토큰이 정한다';

-- api_token_id 가 없는 예전 연결은 여기서 끊지 않는다(운영자가 직접 처리). 코드가 MCP 호출과 refresh 에서 거절하고 예전 permission_keys 로 되살리지 않는다.
