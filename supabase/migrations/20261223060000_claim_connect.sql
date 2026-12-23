-- 임시 워크스페이스를 계정에 연결하는 명령. 추가만 하고 기존 데이터는 건드리지 않는다.
alter table public.claimables
  add column if not exists claimed_created boolean not null default false, -- 연결하면서 새로 만든 워크스페이스인가
  add column if not exists undone_at timestamptz;

create table if not exists public.claimable_reports (
  id uuid primary key default gen_random_uuid(),
  claimable_id uuid not null references public.claimables(id) on delete cascade,
  ip_hash text,
  note text,
  created_at timestamptz not null default now()
);
alter table public.claimable_reports enable row level security;
comment on table public.claimable_reports is '이미 연결됨 화면의 신고 접수 기록(기록만 남긴다)';

-- 틀린 코드를 센다. 한도에 닿으면 잠근다. 한 문장으로 세므로 동시 입력도 건너뛰지 않는다
create or replace function public.cmd_claim_wrong(p_id uuid, p_max int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c claimables;
begin
  update claimables set wrong_count = wrong_count + 1,
    locked_at = case when wrong_count + 1 >= p_max then coalesce(locked_at, now()) else locked_at end
  where id = p_id and claimed_at is null returning * into c;
  if not found then return jsonb_build_object('wrong_count', 0, 'locked', false); end if;
  return jsonb_build_object('wrong_count', c.wrong_count, 'locked', c.locked_at is not null);
end $$;

-- 연결: 새 워크스페이스(p_target null) 또는 기존 워크스페이스에 사이트로 더하고, 받은 것을 옮긴다. 한 트랜잭션이다
create or replace function public.cmd_claim_connect(p_id uuid, p_account uuid, p_target uuid, p_slug text, p_name text, p_ip_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c claimables; v_tmp uuid; v_dest uuid; v_slug text; v_t text; v_cols int;
begin
  select * into c from claimables where id = p_id for update;
  if not found then raise exception 'claim_not_found' using errcode = 'P0001'; end if;
  if c.claimed_at is not null then raise exception 'claim_taken' using errcode = 'P0001'; end if;
  if c.locked_at is not null then raise exception 'claim_locked' using errcode = 'P0001'; end if;
  if c.retired_at is not null or c.expires_at <= now() then raise exception 'claim_expired' using errcode = 'P0001'; end if;
  v_tmp := c.workspace_id;

  -- 이 도메인이 다른 워크스페이스에서 확인된 사이트(코어가 한 번이라도 보고)면 막는다
  if exists (select 1 from widgets w join workspaces x on x.id = w.workspace_id
             where x.id <> v_tmp and x.slug not like 'tmp-%' and x.deleted_at is null and w.core_seen_at is not null and c.origin = any(w.allowed_origins)) then
    raise exception 'domain_taken' using errcode = 'P0001';
  end if;

  if p_target is null then
    perform pg_advisory_xact_lock(hashtext('self_signup:' || p_account::text));
    if exists (select 1 from workspaces w where w.owner_account_id = p_account and plan_value(w.id, 'workspace_limit') is not null and w.deleted_at is null) then
      raise exception 'free_limit' using errcode = 'P0001';
    end if;
    insert into workspaces (slug, name, owner_account_id, plan) values (p_slug, p_name, p_account, 'free') returning id into v_dest;
    insert into memberships (workspace_id, account_id, status) values (v_dest, p_account, 'active');
  else
    if not exists (select 1 from memberships where workspace_id = p_target and account_id = p_account and status = 'active')
       or not exists (select 1 from workspaces where id = p_target and deleted_at is null and locked_at is null) then
      raise exception 'not_member' using errcode = 'P0001';
    end if;
    v_dest := p_target;
  end if;

  -- 사이트와 그동안 받은 것을 옮긴다. 설치 코드의 widget key 는 그대로라 옛 임시 주소(slug)는 앱이 이 행을 보고 이어 준다
  update widgets set workspace_id = v_dest where id = c.widget_id; -- 같은 key 가 이미 있으면 23505
  foreach v_t in array array['conversations','messages','contacts','contact_identities','devices','forms','form_questions','form_responses','contact_visits','contact_sites','contact_field_values'] loop
    if to_regclass('public.' || v_t) is not null then
      select count(*) into v_cols from information_schema.columns where table_schema = 'public' and table_name = v_t and column_name = 'workspace_id';
      if v_cols = 1 then execute format('update public.%I set workspace_id = $1 where workspace_id = $2', v_t) using v_dest, v_tmp; end if;
    end if;
  end loop;

  update claimables set claimed_at = now(), claimed_workspace_id = v_dest, claimed_account_id = p_account, claimed_ip_hash = p_ip_hash, claimed_created = (p_target is null) where id = p_id;
  select slug into v_slug from workspaces where id = v_dest;
  perform emit_event(v_dest, 'workspace.claimed', 'workspace', v_dest, jsonb_build_object('type', 'operator', 'id', p_account),
    jsonb_build_object('claimable', p_id, 'from', v_tmp, 'created', p_target is null, 'visibility', 'internal'));
  return jsonb_build_object('workspace_id', v_dest, 'slug', v_slug, 'widget_id', c.widget_id);
end $$;

-- 되돌리기(운영자): 사이트와 그 사이트로 받은 것을 임시 워크스페이스로 돌리고 연결 전 상태로 만든다.
-- 연결하면서 새로 만든 워크스페이스는 사이트가 모두 빠졌으면 삭제 예약한다. widget_id 가 없는 표(연락처 등)는 옮긴 채 둔다.
create or replace function public.cmd_claim_undo(p_id uuid, p_by text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c claimables; v_t text; v_cols int;
begin
  select * into c from claimables where id = p_id for update;
  if not found or c.claimed_at is null then raise exception 'claim_not_claimed' using errcode = 'P0001'; end if;
  foreach v_t in array array['conversations','messages','devices','form_responses','forms'] loop
    if to_regclass('public.' || v_t) is not null then
      select count(*) into v_cols from information_schema.columns where table_schema = 'public' and table_name = v_t and column_name in ('workspace_id', 'widget_id');
      if v_cols = 2 then execute format('update public.%I set workspace_id = $1 where workspace_id = $2 and widget_id = $3', v_t) using c.workspace_id, c.claimed_workspace_id, c.widget_id; end if;
    end if;
  end loop;
  update widgets set workspace_id = c.workspace_id where id = c.widget_id;
  if c.claimed_created and not exists (select 1 from widgets where workspace_id = c.claimed_workspace_id) then
    update workspaces set deleted_at = now() where id = c.claimed_workspace_id;
  end if;
  update claimables set claimed_at = null, claimed_workspace_id = null, claimed_account_id = null, claimed_ip_hash = null, claimed_created = false, undone_at = now(), wrong_count = 0, locked_at = null where id = p_id;
  perform emit_event(c.workspace_id, 'workspace.claim_undone', 'workspace', c.workspace_id, jsonb_build_object('type', 'system', 'id', p_by),
    jsonb_build_object('claimable', p_id, 'from', c.claimed_workspace_id, 'visibility', 'internal'));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.cmd_claim_report(p_id uuid, p_ip_hash text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into claimable_reports (claimable_id, ip_hash, note) values (p_id, p_ip_hash, left(p_note, 500));
$$;

revoke all on function public.cmd_claim_wrong(uuid, int), public.cmd_claim_connect(uuid, uuid, uuid, text, text, text),
  public.cmd_claim_undo(uuid, text), public.cmd_claim_report(uuid, text, text) from public, anon, authenticated;
grant execute on function public.cmd_claim_wrong(uuid, int), public.cmd_claim_connect(uuid, uuid, uuid, text, text, text),
  public.cmd_claim_undo(uuid, text), public.cmd_claim_report(uuid, text, text) to service_role;
