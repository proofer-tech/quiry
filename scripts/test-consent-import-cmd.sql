-- 약관 가져오기(20261217020000) 시험: pofol 항목을 proofer 로 가져오면 초안만 생기고 동의 기록은 0. 기초 테이블은 뼈대로 만든다.
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role;
create table workspaces (id uuid primary key default gen_random_uuid(), settings jsonb default '{}', contact_locked_at timestamptz);
create table accounts (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, key text, show_in_app boolean, page_slug text, created_at timestamptz default now());
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, merged_into uuid);
create table contact_identities (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, kind text, value text, verified_at timestamptz);
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, contact_id uuid, last_message_at timestamptz, last_message_preview text, last_message_sender text, operator_unread_count int default 0, status text default 'open');
create table messages (id uuid primary key default gen_random_uuid(), workspace_id uuid, conversation_id uuid, sender_type text, sender_contact_id uuid, body text, created_at timestamptz default now());
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_type text, aggregate_id uuid, payload jsonb, created_at timestamptz default now());
create function preview(t text) returns text language sql as $$ select left(t, 80) $$;
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ insert into events (workspace_id, type, aggregate_type, aggregate_id, payload) values (ws, t, at, aid, p) $$;
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select true $$;
create schema if not exists auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table permissions (key text primary key, area text, description text, scope text);
create table permission_groups (id uuid primary key default gen_random_uuid());
create table permission_group_items (group_id uuid, permission_key text, primary key (group_id, permission_key));
create table api_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
create table oauth_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
\i supabase/migrations/20261207010000_send.sql
\i supabase/migrations/20261214055000_consent_tables.sql
\i supabase/migrations/20261214060000_consent_cmd.sql
\i supabase/migrations/20261214070000_consent_item_seed.sql
\i supabase/migrations/20261214080000_consent_publish_note.sql
\i supabase/migrations/20261216010000_consent_publish_backdated.sql
create table imports (id uuid primary key, workspace_id uuid); create table contact_field_defs (id uuid primary key);
\i supabase/migrations/20261216020000_consent_import.sql
\i supabase/migrations/20261216040001_consent_notices.sql
\i supabase/migrations/20261216060001_send_group.sql
\i supabase/migrations/20261216070000_consent_publish_notify.sql
\i supabase/migrations/20261216080000_consent_text_events.sql
\i supabase/migrations/20261217010000_consent_items_site.sql
\i supabase/migrations/20261217020000_consent_import.sql
create table terms_acceptances (id uuid primary key default gen_random_uuid());
\i supabase/migrations/20261218010000_consent_posted_on.sql

do $$
declare w uuid; w2 uuid; a uuid := gen_random_uuid(); pofol uuid; proofer uuid; other uuid; ipp uuid; ipr uuid; icus uuid; inp uuid; t uuid; t2 uuid; r jsonb; code text; ev int;
  function_dummy int;
begin
  insert into workspaces default values returning id into w;
  insert into widgets (workspace_id, key) values (w, 'pofol') returning id into pofol;
  insert into widgets (workspace_id, key) values (w, 'proofer') returning id into proofer;
  insert into workspaces default values returning id into w2;
  insert into widgets (workspace_id, key) values (w2, 'x') returning id into other;
  select id into ipp from consent_items where widget_id = pofol and template_key = 'privacy';
  select id into ipr from consent_items where widget_id = proofer and template_key = 'privacy';
  select id into inp from consent_items where widget_id = pofol and template_key = 'night_ad';
  icus := (cmd_consent(w, a, 'item_create', jsonb_build_object('name', '직접', 'site_id', pofol))->>'id')::uuid;
  t := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', ipp, 'effective_on', '2026-01-01', 'body', 'pofol 처리방침'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t, 'deploy_note', 'x'));
  t := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', icus, 'effective_on', '2026-01-01', 'body', '직접 항목 본문'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t, 'deploy_note', 'x'));
  -- 동의 기록이 있어도 가져오지 않는다
  perform cmd_consent(w, a, 'manual', jsonb_build_object('item_id', ipp, 'contact_id', gen_random_uuid(), 'path', 'p', 'evidence', 'e'));

  -- I1 같은 template_key 항목이 있으면 그 항목의 초안으로
  r := cmd_consent_import(w, a, pofol, proofer, array[ipp]);
  assert r->'items'->0->>'status' = 'drafted' and (r->'items'->0->>'item_id')::uuid = ipr, 'I1 대상 항목의 초안';
  assert (select body = 'pofol 처리방침' and published_at is null from consent_texts where item_id = ipr), 'I1b 초안 본문 복사';
  assert (select count(*) = 0 from consents where item_id = ipr) and (select count(*) = 0 from consent_events where item_id = ipr), 'I1c 동의 기록 0';
  assert (select count(*) = 0 from consent_texts where item_id = ipr and published_at is not null), 'I1d 배포 기록 0';
  -- I2 초안이 이미 있으면 선택한 경우에만 덮어쓴다
  perform set_config('quiry.consent_cmd', '1', true); update consent_texts set body = '고친 초안' where item_id = ipr; perform set_config('quiry.consent_cmd', '', true);
  r := cmd_consent_import(w, a, pofol, proofer, array[ipp]);
  assert r->'items'->0->>'status' = 'skipped' and (select body = '고친 초안' from consent_texts where item_id = ipr), 'I2 건너뜀';
  r := cmd_consent_import(w, a, pofol, proofer, array[ipp], array[ipp]);
  assert r->'items'->0->>'status' = 'overwritten' and (select body = 'pofol 처리방침' and count(*) over () = 1 from consent_texts where item_id = ipr), 'I2b 덮어씀';
  -- I3 직접 만든 항목은 새 항목과 초안
  r := cmd_consent_import(w, a, pofol, proofer, array[icus]);
  assert r->'items'->0->>'status' = 'created', 'I3 새 항목';
  assert (select i.widget_id = proofer and i.name = '직접' and i.template_key is null and (select body from consent_texts where item_id = i.id and published_at is null) = '직접 항목 본문' from consent_items i where id = (r->'items'->0->>'item_id')::uuid), 'I3b 새 항목 초안';
  -- I4 배포한 적 없으면 거절하고 아무것도 안 바뀐다(전체 취소)
  ev := (select count(*) from events);
  begin perform cmd_consent_import(w, a, pofol, proofer, array[icus, inp]); exception when others then code := sqlerrm; end;
  assert code = 'item_not_published', 'I4 미배포 거절: ' || coalesce(code, 'null');
  assert (select count(*) from events) = ev, 'I4b 전체 취소';
  -- I5 같은 사이트, 다른 워크스페이스, 원본 사이트 밖 항목
  code := null; begin perform cmd_consent_import(w, a, pofol, pofol, array[ipp]); exception when others then code := sqlerrm; end; assert code = 'same_site', 'I5 같은 사이트';
  code := null; begin perform cmd_consent_import(w, a, pofol, other, array[ipp]); exception when others then code := sqlerrm; end; assert code = 'site_not_found', 'I5b 다른 워크스페이스';
  code := null; begin perform cmd_consent_import(w, a, proofer, pofol, array[ipp]); exception when others then code := sqlerrm; end; assert code = 'item_not_found', 'I5c 원본 사이트 밖 항목';
  -- I6 이벤트
  assert (select count(*) = 1 and bool_and(payload->>'site' = 'proofer' and (payload->>'copied_from')::uuid = icus) from events where type = 'consent.item_created' and payload ? 'copied_from'), 'I6 item_created';
  assert (select count(*) >= 2 and bool_and(payload ? 'copied_from_text') from events where type = 'consent.text_created' and payload ? 'copied_from_text'), 'I6b text_created';
  assert (select count(*) = 1 from events where type = 'consent.text_updated' and payload ? 'copied_from_text'), 'I6c text_updated';
  assert (select count(*) = 0 from consents where item_id in (select id from consent_items where widget_id = proofer)), 'I7 proofer 동의 기록 0';
  raise notice 'ok';
end $$;

-- 게시일(posted_on)과 item_create 이벤트(20261218010000)
do $$
declare w uuid; a uuid := gen_random_uuid(); s uuid; i uuid; t1 uuid; t2 uuid; t3 uuid; t4 uuid; bad text;
begin
  insert into workspaces default values returning id into w;
  insert into widgets (workspace_id, key) values (w, 'po') returning id into s;
  i := (cmd_consent(w, a, 'item_create', jsonb_build_object('name', '이관', 'site_id', s))->>'id')::uuid;
  assert (select count(*) = 1 and bool_and(payload->>'site' = 'po') from events where type = 'consent.item_created' and aggregate_id = i), 'P0 item_create 이벤트';
  t1 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', '2025-03-01', 'body', 'a'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t1, 'deploy_note', 'x', 'posted_on', '2025-02-20'));
  assert (select posted_on = '2025-02-20' from consent_texts where id = t1), 'P1 과거 게시일 저장';
  t2 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', '2025-04-01', 'body', 'b'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t2, 'deploy_note', 'x'));
  assert (select posted_on is null from consent_texts where id = t2), 'P2 비우면 null';
  t3 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', '2025-05-01', 'body', 'c'))->>'id')::uuid;
  bad := null; begin perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t3, 'deploy_note', 'x', 'posted_on', '2025-05-02')); exception when others then bad := sqlerrm; end;
  assert bad = 'posted_on_after_effective', 'P3 시행일 이후 거절 ' || coalesce(bad, 'null');
  t4 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', i, 'effective_on', '2099-01-01', 'body', 'd'))->>'id')::uuid;
  bad := null; begin perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t4, 'deploy_note', 'x', 'posted_on', (current_date + 2)::text)); exception when others then bad := sqlerrm; end;
  assert bad = 'posted_on_future', 'P4 오늘 이후 거절 ' || coalesce(bad, 'null');
  assert (select count(*) = 2 and bool_and(published_at is null) from consent_texts where id in (t3, t4)), 'P5 거절되면 배포 안 됨';
  raise notice 'posted_on ok';
end $$;
