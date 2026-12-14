-- cmd_consent(20261214060000) 시험: 한 호출이 이력, 현재 상태, events 신호를 함께 남기고 실패하면 셋 다 남지 않는다. 직접 쓰기 거절, 직접 입력 증빙, 왕복.
create role authenticated; create role anon; create role service_role bypassrls;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid());
grant all on workspaces to service_role;
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select false $$;
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_id uuid, payload jsonb);
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language plpgsql as $$
begin
  if p->>'source' = 'boom' then raise exception 'emit 실패'; end if;
  insert into events (workspace_id, type, aggregate_id, payload) values (ws, t, aid, p);
end $$;
insert into workspaces default values;
\i supabase/migrations/20261214055000_consent_tables.sql
\i supabase/migrations/20261214060000_consent_cmd.sql
\i supabase/migrations/20261214070000_consent_item_seed.sql

do $$
declare w uuid; a uuid := gen_random_uuid(); c uuid := gen_random_uuid(); i uuid; t uuid; r jsonb; n int; denied boolean;
begin
  select id into w from workspaces;
  set local role service_role;
  -- 서비스 키로 워크스페이스를 만들면 시드가 돈다(시드는 소유자 권한)
  insert into workspaces default values;
  assert (select count(*) from consent_items) >= 8, '시드가 service_role 에서도 돌아야 한다';
  -- item_seed: 기본 템플릿 4개를 없는 것만 만든다(이미 있으면 두 번 불러도 4개)
  r := cmd_consent(w, a, 'item_seed', '{}'); r := cmd_consent(w, a, 'item_seed', '{}');
  assert (r->>'count')::int = 4 and (select count(*) from consent_items where workspace_id = w and template_key is not null) = 4, 'item_seed 는 중복을 만들지 않는다';
  r := cmd_consent(w, a, 'item_create', '{"name":"행사 안내"}'); i := (r->>'id')::uuid;
  r := cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', '2026-12-20', 'body', '안내 수신에 동의합니다'));
  t := (r->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t));
  -- 호출 한 번이 이력 1, 상태 갱신, events 1 을 남긴다
  r := cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', c, 'item_id', i, 'text_id', t));
  assert (select count(*) from consent_events where contact_id = c) = 1, '이력 한 건';
  assert (select status from consents where contact_id = c and item_id = i) = 'granted', '상태 granted';
  assert (select count(*) from events where type = 'consent.granted' and aggregate_id = c) = 1, '신호 한 건';
  perform cmd_consent(w, a, 'withdraw', jsonb_build_object('contact_id', c, 'item_id', i));
  assert (select status from consents where contact_id = c and item_id = i) = 'withdrawn', '철회 반영';
  assert (select count(*) from consent_events where contact_id = c) = 2, '이력은 쌓인다';
  assert (select count(*) from events where type = 'consent.withdrawn') = 1, '철회 신호';
  -- 중간 실패면 셋 다 남지 않는다(emit_event 가 마지막에 실패하도록 한다)
  begin
    perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', c, 'item_id', i, 'source', 'boom'));
    assert false, '실패해야 한다';
  exception when sqlstate 'P0001' then null; end;
  assert (select count(*) from consent_events where contact_id = c) = 2, '실패 뒤 이력 그대로';
  assert (select status from consents where contact_id = c and item_id = i) = 'withdrawn', '실패 뒤 상태 그대로';
  assert (select count(*) from events where type = 'consent.granted') = 1, '실패 뒤 신호 그대로';
  -- 직접 쓰기는 service_role 이어도 거절된다
  denied := false; begin insert into consent_events (workspace_id, contact_id, item_id, kind) values (w, c, i, 'granted'); exception when insufficient_privilege then denied := true; end;
  assert denied, 'consent_events 직접 insert';
  denied := false; begin update consents set status = 'granted'; exception when insufficient_privilege then denied := true; end;
  assert denied, 'consents 직접 update';
  denied := false; begin insert into consent_items (workspace_id, name) values (w, 'x'); exception when insufficient_privilege then denied := true; end;
  assert denied, 'consent_items 직접 insert';
  denied := false; begin delete from consent_texts; exception when insufficient_privilege then denied := true; end;
  assert denied, 'consent_texts 직접 delete';
  -- 직접 입력은 경로와 증빙이 모두 있어야 한다
  denied := false; begin perform cmd_consent(w, a, 'manual', jsonb_build_object('contact_id', c, 'item_id', i, 'path', '전화', 'evidence', ' ')); exception when sqlstate 'P0001' then denied := true; end;
  assert denied, '증빙 비면 거절';
  denied := false; begin perform cmd_consent(w, a, 'manual', jsonb_build_object('contact_id', c, 'item_id', i, 'evidence', '녹취 12')); exception when sqlstate 'P0001' then denied := true; end;
  assert denied, '경로 비면 거절';
  perform cmd_consent(w, a, 'manual', jsonb_build_object('contact_id', c, 'item_id', i, 'path', '전화', 'evidence', '녹취 12'));
  assert (select meta->>'evidence' from consent_events order by id desc limit 1) = '녹취 12', '증빙 저장';
  assert (select source from consent_events order by id desc limit 1) = 'manual', '수기 source';
  reset role;
  -- 소유자(슈퍼유저)가 직접 써도 표지가 없으면 거절된다
  denied := false; begin insert into consent_items (workspace_id, name) values (w, 'x'); exception when sqlstate 'P0001' then denied := true; end;
  assert denied, '표지 없는 직접 insert';
  -- 워크스페이스 삭제 연쇄는 통과한다
  delete from workspaces where id = w;
  assert (select count(*) from consent_events where workspace_id = w) = 0, '연쇄 삭제';
end $$;

-- 수신 거부 링크(20261214120000): 그 사이트의 마케팅 동의만 철회하고, 다른 사이트의 광고 동의는 그대로다
\i supabase/migrations/20261214120000_send_unsub_consent.sql
do $$
declare w1 uuid; w2 uuid; c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); i1 uuid; i2 uuid; a uuid := gen_random_uuid(); n int;
begin
  insert into workspaces default values returning id into w1; insert into workspaces default values returning id into w2;
  select id into i1 from consent_items where workspace_id = w1 and template_key = 'marketing_email';
  select id into i2 from consent_items where workspace_id = w2 and template_key = 'marketing_email';
  perform cmd_consent(w1, a, 'grant', jsonb_build_object('contact_id', c1, 'item_id', i1));
  perform cmd_consent(w2, a, 'grant', jsonb_build_object('contact_id', c2, 'item_id', i2));
  perform send_unsub_consent(w1, c1, true); perform send_unsub_consent(w1, c1, true);
  assert (select status from consents where contact_id = c1 and item_id = i1) = 'withdrawn', '메일을 보낸 사이트는 철회';
  assert (select status from consents where contact_id = c2 and item_id = i2) = 'granted', '다른 사이트의 광고 동의는 그대로';
  assert (select count(*) from consent_events where contact_id = c1 and source = 'unsub_link') = 1, '두 번 눌러도 이력은 한 건';
  perform send_unsub_consent(w1, c1, false);
  assert (select status from consents where contact_id = c1 and item_id = i1) = 'granted', '다시 수신하기';
  -- 동의 기록이 없던 고객은 거부해도 동의 기록을 만들지 않는다
  perform send_unsub_consent(w1, gen_random_uuid(), true);
  select count(*) into n from consent_events where source = 'unsub_link'; assert n = 1, '동의 없던 고객은 기록 없음';
end $$;

-- 왕복: 되돌리고 다시 적용한다
drop function cmd_consent(uuid, uuid, text, jsonb), consent_write_guard() cascade;
\i supabase/migrations/20261214060000_consent_cmd.sql
\i supabase/migrations/20261214070000_consent_item_seed.sql
select 'consent cmd ok: ' || count(*) from consent_items;
