-- consent_follow_merge(20261216000000) 시험: 병합 뒤 이력이 남은 고객에게 붙고(삭제 없음), 항목별 상태가 occurred_at 최신, 동시각이면 event id 큰 쪽을 따른다.
create role authenticated; create role anon; create role service_role bypassrls;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid());
grant all on workspaces to service_role;
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select false $$;
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_id uuid, payload jsonb);
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language plpgsql as $$
begin insert into events (workspace_id, type, aggregate_id, payload) values (ws, t, aid, p); end $$;
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid not null, merged_into uuid);
insert into workspaces default values;
\i supabase/migrations/20261214055000_consent_tables.sql
\i supabase/migrations/20261214060000_consent_cmd.sql
\i supabase/migrations/20261216000000_consent_follow_merge.sql

do $$
declare w uuid; a uuid := gen_random_uuid(); i1 uuid; i2 uuid; i3 uuid; c1 uuid; c2 uuid; c3 uuid; c4 uuid; before_n int;
begin
  select id into w from workspaces;
  insert into contacts (workspace_id) values (w) returning id into c1;
  insert into contacts (workspace_id) values (w) returning id into c2;
  select id into i1 from consent_items where workspace_id = w and template_key = 'marketing_email';
  select id into i2 from consent_items where workspace_id = w and template_key = 'marketing_sms';
  select id into i3 from consent_items where workspace_id = w and template_key = 'night_ad';
  -- i1: c1 동의(10시) 뒤 c2 철회(11시) -> withdrawn / i2: c1 철회(10시) 뒤 c2 동의(11시) -> granted
  perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', c1, 'item_id', i1, 'occurred_at', '2026-12-01T10:00:00Z'));
  perform cmd_consent(w, a, 'withdraw', jsonb_build_object('contact_id', c2, 'item_id', i1, 'occurred_at', '2026-12-01T11:00:00Z'));
  perform cmd_consent(w, a, 'withdraw', jsonb_build_object('contact_id', c1, 'item_id', i2, 'occurred_at', '2026-12-01T10:00:00Z'));
  perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', c2, 'item_id', i2, 'occurred_at', '2026-12-01T11:00:00Z'));
  -- i3: 같은 시각 동률. 먼저 쓴 c1 동의(id 작음), 나중에 쓴 c2 철회(id 큼) -> withdrawn
  perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', c1, 'item_id', i3, 'occurred_at', '2026-12-01T12:00:00Z'));
  perform cmd_consent(w, a, 'withdraw', jsonb_build_object('contact_id', c2, 'item_id', i3, 'occurred_at', '2026-12-01T12:00:00Z'));
  select count(*) into before_n from consent_events;
  assert before_n = 6;

  update contacts set merged_into = c1 where id = c2;

  assert (select count(*) from consent_events) = before_n, '이력은 지워지지 않는다';
  assert (select count(*) from consent_events where contact_id = c2) = 0, '옛 고객에 이력이 남지 않는다';
  assert (select count(*) from consent_events where contact_id = c1) = 6, '남은 고객에게 모두 붙는다';
  assert (select count(*) from consents where contact_id = c2) = 0, '옛 고객 상태 행은 없다';
  assert (select status from consents where contact_id = c1 and item_id = i1) = 'withdrawn', '철회가 더 늦으면 withdrawn';
  assert (select status from consents where contact_id = c1 and item_id = i2) = 'granted', '동의가 더 늦으면 granted';
  assert (select status from consents where contact_id = c1 and item_id = i3) = 'withdrawn', '동시각이면 event id 큰 쪽(철회)';
  assert (select count(*) from events where type = 'consent.merged' and aggregate_id = c1) = 1, '병합 신호 한 건';

  -- 동시각 반대 순서: 철회가 먼저 쓰이고 동의가 나중이면 granted
  insert into contacts (workspace_id) values (w) returning id into c3;
  insert into contacts (workspace_id) values (w) returning id into c4;
  perform cmd_consent(w, a, 'withdraw', jsonb_build_object('contact_id', c3, 'item_id', i1, 'occurred_at', '2026-12-02T09:00:00Z'));
  perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', c4, 'item_id', i1, 'occurred_at', '2026-12-02T09:00:00Z'));
  update contacts set merged_into = c3 where id = c4;
  assert (select status from consents where contact_id = c3 and item_id = i1) = 'granted', '동시각이면 id 큰 동의가 이긴다';
  -- 직접 쓰기는 여전히 막힌다
  begin delete from consent_events; assert false, '직접 삭제가 통과했다'; exception when others then assert sqlerrm like '%추가만%' or sqlerrm like '%cmd_consent%' or sqlerrm like '%permission%', sqlerrm; end;
  raise notice 'consent merge ok';
end $$;
