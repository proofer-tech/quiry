-- 임시 워크스페이스(가입 없이 먼저 붙기) 연결 상태. 추가만 하고 기존 데이터는 건드리지 않는다.
-- 토큰과 6자리 코드는 원문을 저장하지 않고 해시만 둔다(원문은 서버 비밀값에서 id 로 다시 계산한다).
create table if not exists public.claimables (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  widget_id uuid,
  origin text not null,
  modules text[] not null default '{chat}',
  ref text,
  token_hash text not null unique,
  code_hash text not null,
  expires_at timestamptz not null,
  wrong_count int not null default 0,
  locked_at timestamptz,
  claimed_at timestamptz,
  claimed_workspace_id uuid references public.workspaces(id) on delete set null,
  claimed_account_id uuid references public.accounts(id) on delete set null,
  claimed_ip_hash text,
  ip_hash text,
  retired_at timestamptz,
  created_at timestamptz not null default now()
);
-- 같은 origin 에는 연결 전 임시가 하나. 기한이 지난 것은 앱이 retired_at 을 채워 새로 만들 자리를 비운다
create unique index if not exists claimables_open_origin_idx on public.claimables (origin) where claimed_at is null and retired_at is null;
create index if not exists claimables_ip_idx on public.claimables (ip_hash, created_at);
alter table public.claimables enable row level security; -- 다른 테이블처럼 정책 없이 막고 앱 서버만 접근한다
comment on table public.claimables is '임시 워크스페이스 연결 상태(토큰과 코드는 해시만)';

-- 소유자 없는 임시 워크스페이스와 첫 사이트를 한 번에 만든다. service role 만 부른다
create or replace function public.create_claimable_workspace(p_slug text, p_name text, p_widget_key text, p_origins text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_w uuid;
begin
  insert into workspaces (slug, name, plan) values (p_slug, p_name, 'free') returning id into v_ws;
  insert into widgets (workspace_id, key, name, display_name, allowed_origins) values (v_ws, p_widget_key, p_name, p_name, p_origins) returning id into v_w;
  return jsonb_build_object('workspace_id', v_ws, 'widget_id', v_w);
end $$;
revoke all on function public.create_claimable_workspace(text, text, text, text[]) from public, anon, authenticated;
grant execute on function public.create_claimable_workspace(text, text, text, text[]) to service_role;
