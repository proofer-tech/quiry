-- cmd_claim_* SQL 스모크 시험. 기본 스키마가 저장소에 없어 필요한 표만 흉내 낸다.
-- 실행: createdb claimt && psql -v ON_ERROR_STOP=1 claimt -f scripts/test-claim.sql && dropdb claimt
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create table accounts (id uuid primary key default gen_random_uuid());
create table workspaces (id uuid primary key default gen_random_uuid(), slug text unique, name text, owner_account_id uuid, plan text, deleted_at timestamptz, locked_at timestamptz);
create table memberships (workspace_id uuid, account_id uuid, status text, primary key (workspace_id, account_id));
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, key text, name text, display_name text, allowed_origins text[], core_seen_at timestamptz, unique (workspace_id, key));
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid);
create function plan_value(uuid, text) returns int language sql as $$ select 1 $$;
create function emit_event(uuid, text, text, uuid, jsonb, jsonb) returns void language sql as $$ select $$;
\i supabase/migrations/20261223050000_claimables.sql
\i supabase/migrations/20261223060000_claim_connect.sql
do $$
declare acc uuid := gen_random_uuid(); r jsonb; c uuid; tmpws uuid; w uuid; dest uuid; ex uuid; n int; res jsonb;
begin
  insert into accounts values (acc);
  r := create_claimable_workspace('tmp-aaaaaaaaaa', 's.lovable.app', 's-lovable-app', array['https://s.lovable.app']);
  tmpws := (r->>'workspace_id')::uuid; w := (r->>'widget_id')::uuid;
  insert into claimables (workspace_id, widget_id, origin, token_hash, code_hash, expires_at) values (tmpws, w, 'https://s.lovable.app', 't', 'c', now() + interval '7 days') returning id into c;
  insert into conversations (workspace_id, widget_id) values (tmpws, w);
  -- 오입력 5회 잠금
  for i in 1..4 loop res := cmd_claim_wrong(c, 5); assert not (res->>'locked')::bool; end loop;
  res := cmd_claim_wrong(c, 5); assert (res->>'locked')::bool, 'not locked';
  begin perform cmd_claim_connect(c, acc, null, 'shop', 'Shop', 'h'); assert false; exception when others then assert sqlerrm = 'claim_locked', sqlerrm; end;
  update claimables set locked_at = null, wrong_count = 0 where id = c;
  -- 새 워크스페이스
  res := cmd_claim_connect(c, acc, null, 'shop', 'Shop', 'iph'); dest := (res->>'workspace_id')::uuid;
  assert (select workspace_id from widgets where id = w) = dest, 'widget not moved';
  assert (select workspace_id from conversations limit 1) = dest, 'conversation not moved';
  assert (select claimed_account_id from claimables where id = c) = acc and (select claimed_ip_hash from claimables where id = c) = 'iph';
  begin perform cmd_claim_connect(c, acc, null, 'shop2', 'S', 'h'); assert false; exception when others then assert sqlerrm = 'claim_taken', sqlerrm; end;
  -- 되돌리기
  perform cmd_claim_undo(c, 'test');
  assert (select workspace_id from widgets where id = w) = tmpws and (select workspace_id from conversations limit 1) = tmpws, 'undo failed';
  assert (select deleted_at from workspaces where id = dest) is not null, 'created ws not retired';
  assert (select claimed_at from claimables where id = c) is null;
  -- 기존 워크스페이스 + 도메인 충돌
  insert into workspaces (slug, name, owner_account_id, plan) values ('mine', 'M', acc, 'free') returning id into ex;
  insert into memberships values (ex, acc, 'active');
  insert into widgets (workspace_id, key, allowed_origins, core_seen_at) values (ex, 'other', array['https://s.lovable.app'], now());
  begin perform cmd_claim_connect(c, acc, ex, '', '', 'h'); assert false; exception when others then assert sqlerrm = 'domain_taken', sqlerrm; end;
  update widgets set core_seen_at = null where workspace_id = ex;
  perform cmd_claim_connect(c, acc, ex, '', '', 'h');
  assert (select workspace_id from widgets where id = w) = ex, 'site not added to existing';
  perform cmd_claim_report(c, 'iph', 'not me');
  assert (select count(*) from claimable_reports) = 1;
  raise notice 'sql ok';
end $$;
