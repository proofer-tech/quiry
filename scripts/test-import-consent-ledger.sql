-- 가져온 동의와 응답의 표시, 차감, 되돌림(20261228010000) 시험. 실행: sh scripts/test-import-consent-ledger.sh (postgres 17 필요)
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role bypassrls;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid(), plan text default 'free', settings jsonb default '{}', contact_locked_at timestamptz);
create table accounts (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, key text, show_in_app boolean, page_slug text, created_at timestamptz default now(), unique (id, workspace_id));
create table memberships (workspace_id uuid, account_id uuid);
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, memo text, external_id text, merged_into uuid, locked_at timestamptz, last_seen_at timestamptz, created_at timestamptz default now());
create table contact_identities (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, kind text, value text, verified_at timestamptz, unique (workspace_id, kind, value));
create table devices (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, last_active_at timestamptz);
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, contact_id uuid, page_url text, form_id uuid, source text default 'quiry',
  last_message_at timestamptz, last_message_preview text, last_message_sender text, operator_unread_count int default 0, contact_unread_count int default 0,
  contact_last_read_at timestamptz, status text default 'open', created_at timestamptz default now());
create table messages (id uuid primary key default gen_random_uuid(), workspace_id uuid, conversation_id uuid, sender_type text, sender_contact_id uuid, sender_account_id uuid,
  kind text default 'message', body text, created_at timestamptz default now());
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_type text, aggregate_id uuid, payload jsonb, created_at timestamptz default now());
create function preview(t text) returns text language sql as $$ select left(t, 80) $$;
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ insert into events (workspace_id, type, aggregate_type, aggregate_id, payload) values (ws, t, at, aid, p) $$;
create function account_has_site_permission(a uuid, w uuid, s uuid, k text[]) returns boolean language sql as $$ select true $$;
create function account_has_permission(a uuid, w uuid, k text) returns boolean language sql as $$ select true $$;
create function plan_value(ws uuid, k text) returns bigint language sql as $$ select 100000::bigint $$;
create function can_use(ws uuid, k text) returns boolean language sql as $$ select false $$;
create table permissions (key text primary key, area text, description text, scope text);
create table permission_groups (id uuid primary key default gen_random_uuid());
create table permission_group_items (group_id uuid, permission_key text, primary key (group_id, permission_key));
create table api_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
create table oauth_tokens (id uuid primary key default gen_random_uuid(), permission_keys text[]);
create table forms (id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, title text);
create table form_responses (id uuid primary key default gen_random_uuid(), form_id uuid, workspace_id uuid, widget_id uuid, answers jsonb, draft boolean default false, submitted_at timestamptz,
  contact_id uuid, contact_verified boolean, conversation_id uuid);
create table links (id uuid primary key default gen_random_uuid(), workspace_id uuid, skip_screen boolean, deleted_at timestamptz, status text);
create table link_clicks (id text primary key, link_id uuid, workspace_id uuid, utm jsonb, click_ids jsonb, referrer_domain text, device text, os text, browser text, country text, region text, qr boolean, visitor text);
\i supabase/migrations/20261201070000_data_import.sql
alter table form_responses add column import_id uuid; alter table imports drop constraint if exists imports_kind_check;
\i supabase/migrations/20261207010000_send.sql
\i supabase/migrations/20261214055000_consent_tables.sql
\i supabase/migrations/20261214060000_consent_cmd.sql
\i supabase/migrations/20261214070000_consent_item_seed.sql
\i supabase/migrations/20261214080000_consent_publish_note.sql
\i supabase/migrations/20261216000000_consent_follow_merge.sql
\i supabase/migrations/20261216010000_consent_publish_backdated.sql
create table contact_field_defs (id uuid primary key);
\i supabase/migrations/20261216020000_consent_import.sql
\i supabase/migrations/20261216040001_consent_notices.sql
\i supabase/migrations/20261216060001_send_group.sql
\i supabase/migrations/20261216070000_consent_publish_notify.sql
\i supabase/migrations/20261216080000_consent_text_events.sql
\i supabase/migrations/20261217010000_consent_items_site.sql
\i supabase/migrations/20261217020000_consent_import.sql
create table terms_acceptances (id uuid primary key default gen_random_uuid());
\i supabase/migrations/20261218010000_consent_posted_on.sql
\i supabase/migrations/20261222030000_credit_ledger.sql
\i supabase/migrations/20261222040000_credit_deduct_points.sql
\i supabase/migrations/20261222050000_credit_lock.sql
\i supabase/migrations/20261225094000_consent_text_notify.sql
\i supabase/migrations/20261226120000_consent_notice_reason.sql

-- 열이 생기기 전에 가져온 이력(잔액이 없어 잠김): 진짜 가져오기의 것과, meta 의 id 가 imports 에 없는 것
insert into workspaces default values;
insert into accounts default values;
insert into widgets (workspace_id, key) select id, 'main' from workspaces;
do $$ declare w uuid; a uuid; item uuid; imp uuid; c uuid; begin
  select id into w from workspaces; select id into a from accounts;
  select id into item from consent_items where workspace_id = w and template_key = 'marketing_email';
  insert into imports (workspace_id, account_id, kind) values (w, a, 'contacts') returning id into imp;
  insert into contacts (workspace_id, name) values (w, '옛') returning id into c;
  perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', c, 'item_id', item, 'source', 'import', 'meta', jsonb_build_object('import_id', imp)));
  perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', c, 'item_id', item, 'source', 'import', 'meta', jsonb_build_object('import_id', gen_random_uuid()), 'occurred_at', now() - interval '1 day'));
  insert into form_responses (workspace_id, import_id) values (w, imp);
  assert (select count(*) from consent_events where locked_at is not null) = 2, '잠긴 옛 이력';
end $$;

\i supabase/migrations/20261228010000_import_consent_ledger.sql
\i supabase/migrations/20261228010000_import_consent_ledger.sql

create function imp_on(i uuid) returns void language sql as $$ select set_config('quiry.import_id', coalesce(i::text, ''), true) $$;
create function grant_(w uuid, c uuid, i uuid, k text, extra jsonb default '{}') returns jsonb language sql as
$$ select cmd_consent(w, (select id from accounts limit 1), k, jsonb_build_object('contact_id', c, 'item_id', i) || extra) $$;

do $$
declare
  w uuid; a uuid; mail uuid; sms uuid; priv uuid; imp uuid; imp2 uuid; c uuid; c2 uuid; c3 uuid; c4 uuid; r jsonb; n int; ev bigint; bad boolean; fr uuid;
  t0 timestamptz := now() - interval '100 days'; t1 timestamptz := now() - interval '50 days'; t2 timestamptz := now() - interval '10 days';
  spent bigint;
begin
  select id into w from workspaces; select id into a from accounts;
  select id into mail from consent_items where workspace_id = w and template_key = 'marketing_email';
  select id into sms from consent_items where workspace_id = w and template_key = 'marketing_sms';
  select id into priv from consent_items where workspace_id = w and template_key = 'privacy';

  -- 잔액 0 에서 잠긴 옛 가져오기 행은 차감 없이 풀리고, 가짜 meta 의 행만 잠긴 채 남는다
  n := credits_unlock(w);
  assert n = 2, '옛 가져오기 동의와 응답 2건을 푼다: ' || n;
  assert (select count(*) from credit_ledger where reason = 'consume') = 0, '차감 0';
  assert (select count(*) from consent_events where locked_at is not null) = 1, 'imports 에 없는 id 는 잠긴 채';

  insert into imports (workspace_id, account_id, kind) values (w, a, 'contacts') returning id into imp;
  insert into contacts (workspace_id, name) values (w, 'a') returning id into c;
  -- 가져오기 설정이 켜진 호출만 import_id 를 채운다
  perform imp_on(imp);
  r := grant_(w, c, sms, 'grant', jsonb_build_object('occurred_at', t0));
  perform imp_on(null);
  assert (select import_id = imp and deduct_state = 'none' and locked_at is null from consent_events where id = (r->>'event_id')::bigint), '가져온 동의';
  assert (select payload->>'imported' = 'true' and payload->>'import_id' = imp::text from events where type = 'consent.granted' and (payload->>'event_id')::bigint = (r->>'event_id')::bigint), '이벤트 표시';
  r := grant_(w, c, sms, 'grant', jsonb_build_object('source', 'import', 'import_id', imp, 'meta', jsonb_build_object('import_id', imp)));
  assert (select import_id is null and deduct_state = 'pending' and locked_at is not null from consent_events where id = (r->>'event_id')::bigint), 'source, args, meta 는 믿지 않는다';
  assert (select not (payload ? 'imported') from events where type = 'consent.granted' and (payload->>'event_id')::bigint = (r->>'event_id')::bigint), '일반 이벤트에는 표시 없음';
  n := credits_unlock(w);
  assert n = 0, '잔액이 없으면 직접 받은 동의는 안 풀린다';

  -- 가져온 응답은 차감 0, 실제 응답은 지금처럼
  insert into form_responses (workspace_id, import_id) values (w, imp) returning id into fr;
  assert (select deduct_state = 'none' and locked_at is null from form_responses where id = fr), '가져온 응답';
  insert into form_responses (workspace_id) values (w) returning id into fr;
  assert (select deduct_state = 'pending' from form_responses where id = fr), '실제 응답';

  -- 충전하면 직접 받은 것만 차감한다(append only 와 쓰기 표지를 지나 풀린다)
  insert into credit_buckets (workspace_id, kind, amount, remaining) values (w, 'pack', 1000, 1000);
  assert (select count(*) from consent_events where locked_at is not null) = 0 and (select count(*) from form_responses where locked_at is not null) = 0, '충전하면 모두 풀린다';
  select coalesce(sum(-delta), 0) into spent from credit_ledger where reason = 'consume';
  assert spent = 32, '직접 동의 1, 가짜 meta 1, 실제 응답 30: ' || spent;
  -- 직접 부른 credits_unlock 도 통과한다
  update credit_buckets set remaining = 0;
  perform grant_(w, c, priv, 'grant');
  update credit_buckets set remaining = 10;
  assert credits_unlock(w) = 1, '직접 호출로 풀기';

  -- 중복: 같은 고객, 항목, 종류, 시각
  insert into contacts (workspace_id, name) values (w, 'b') returning id into c2;
  perform imp_on(imp);
  perform grant_(w, c2, sms, 'grant', jsonb_build_object('occurred_at', t0));
  select count(*) into n from consent_events;
  r := grant_(w, c2, sms, 'grant', jsonb_build_object('occurred_at', t0));
  assert (r->>'existing')::boolean and (select count(*) from consent_events) = n, '같은 동의는 늘지 않는다';
  perform grant_(w, c2, sms, 'withdraw', jsonb_build_object('at_missing', true));
  assert (select count(*) from consent_events) = n + 1, '철회 상태가 아니면 날짜 없는 철회를 넣는다';
  r := grant_(w, c2, sms, 'withdraw', jsonb_build_object('at_missing', true));
  assert (r->>'existing')::boolean and (select count(*) from consent_events) = n + 1, '이미 철회면 넣지 않는다';

  -- history_only: 이전부터 철회였던 항목
  perform imp_on(null);
  insert into contacts (workspace_id, name, send_mail_off_at) values (w, 'c', now()) returning id into c3;
  perform grant_(w, c3, sms, 'withdraw', jsonb_build_object('occurred_at', t0));
  perform imp_on(imp);
  r := grant_(w, c3, sms, 'grant', jsonb_build_object('occurred_at', t1));
  assert (r->>'history_only')::boolean, '철회 상태의 항목';
  assert (select status from consents where contact_id = c3 and item_id = sms) = 'withdrawn', '상태 그대로';
  assert (select payload->>'history_only' = 'true' from events where (payload->>'event_id')::bigint = (r->>'event_id')::bigint), '이벤트 표시';
  assert (select deduct_state from consent_events where id = (r->>'event_id')::bigint) = 'none', '차감 없음';
  r := grant_(w, c3, mail, 'grant', jsonb_build_object('occurred_at', t1));
  assert (r->>'history_only')::boolean and not exists (select 1 from consents where contact_id = c3 and item_id = mail), '발송 메일을 끈 고객의 광고 메일';
  r := grant_(w, c3, priv, 'grant', jsonb_build_object('occurred_at', t1));
  assert not coalesce((r->>'history_only')::boolean, false) and (select status from consents where contact_id = c3 and item_id = priv) = 'granted', '다른 항목은 들어간다';
  -- 한 파일 안의 철회와 동의는 늦은 쪽이 이긴다(순서 무관)
  insert into contacts (workspace_id, name) values (w, 'd') returning id into c4;
  r := grant_(w, c4, sms, 'withdraw', jsonb_build_object('occurred_at', t0));
  r := grant_(w, c4, sms, 'grant', jsonb_build_object('occurred_at', t1));
  assert not coalesce((r->>'history_only')::boolean, false) and (select status from consents where contact_id = c4 and item_id = sms) = 'granted', '늦은 동의';
  r := grant_(w, c4, mail, 'grant', jsonb_build_object('occurred_at', t0));
  r := grant_(w, c4, mail, 'withdraw', jsonb_build_object('occurred_at', t1));
  assert (select status from consents where contact_id = c4 and item_id = mail) = 'withdrawn', '늦은 철회';
  insert into contacts (workspace_id, name, send_mail_off_at) values (w, 'f', now()) returning id into c2;
  r := grant_(w, c2, sms, 'grant', jsonb_build_object('occurred_at', t1));
  assert not coalesce((r->>'history_only')::boolean, false) and (select status from consents where contact_id = c2 and item_id = sms) = 'granted', '발송 메일을 끈 고객의 광고 문자는 들어간다';
  perform imp_on(null);

  -- 합쳐도 거부 그대로: c3(철회 + 나중 날짜의 이력 전용 동의)를 c4 에서 sms 동의가 없는 새 고객에 합친다
  insert into contacts (workspace_id, name) values (w, 'e') returning id into c2;
  update contacts set merged_into = c2 where id = c3;
  assert (select status from consents where contact_id = c2 and item_id = sms) = 'withdrawn', '합쳐도 거부';
  assert not exists (select 1 from consents where contact_id = c2 and item_id = mail), '이력 전용만 있으면 상태 없음';
  assert not exists (select 1 from consents where contact_id = c3), '옛 고객 상태 없음';

  -- 되돌림: 설정이 있을 때 undone_at 을 한 번만
  select id into ev from consent_events where contact_id = c4 and item_id = sms and kind = 'granted';
  perform set_config('quiry.consent_cmd', '1', true);
  bad := false; begin update consent_events set undone_at = now() where id = ev; exception when others then bad := true; end;
  assert bad, '설정 없이는 막힌다';
  perform set_config('quiry.import_undo', '1', true);
  bad := false; begin update consent_events set undone_at = now(), meta = '{"x": 1}' where id = ev; exception when others then bad := true; end;
  assert bad, '다른 열을 함께 바꾸면 막힌다';
  bad := false; begin delete from consent_events where id = ev; exception when others then bad := true; end;
  assert bad, '삭제는 막힌다';
  update consent_events set undone_at = now() where id = ev;
  bad := false; begin update consent_events set undone_at = null where id = ev; exception when others then bad := true; end;
  assert bad, '다시 지울 수 없다';
  bad := false; begin update consent_events set undone_at = now() + interval '1 hour' where id = ev; exception when others then bad := true; end;
  assert bad, '두 번 채울 수 없다';
  perform set_config('quiry.import_undo', '', true);
  perform set_config('quiry.consent_cmd', '', true);
  assert consent_recompute(w, c4, sms) = 'withdrawn', '남은 이력으로 다시 계산';
  assert (select status from consents where contact_id = c4 and item_id = sms) = 'withdrawn', '상태 줄';
  -- 되돌린 동의는 같은 값을 다시 넣을 수 있고, 유효 이력이 없으면 줄이 지워진다
  perform imp_on(imp);
  r := grant_(w, c4, sms, 'grant', jsonb_build_object('occurred_at', t1));
  assert not coalesce((r->>'existing')::boolean, false), '되돌린 이력은 중복이 아니다';
  perform imp_on(null);
  perform set_config('quiry.consent_cmd', '1', true); perform set_config('quiry.import_undo', '1', true);
  update consent_events set undone_at = now() where contact_id = c4 and item_id = sms and undone_at is null;
  perform set_config('quiry.import_undo', '', true); perform set_config('quiry.consent_cmd', '', true);
  assert consent_recompute(w, c4, sms) is null, '이력이 없으면 null';
  assert not exists (select 1 from consents where contact_id = c4 and item_id = sms), '이력이 없으면 지운다';

  -- 되돌린 잠긴 행은 차감 없이 풀린다
  update credit_buckets set remaining = 0;
  r := grant_(w, c4, priv, 'grant');
  perform set_config('quiry.consent_cmd', '1', true); perform set_config('quiry.import_undo', '1', true);
  update consent_events set undone_at = now() where id = (r->>'event_id')::bigint;
  perform set_config('quiry.import_undo', '', true); perform set_config('quiry.consent_cmd', '', true);
  select count(*) into n from credit_ledger;
  assert credits_unlock(w) = 1 and (select count(*) from credit_ledger) = n, '되돌린 행';

  -- 삭제 연쇄
  delete from workspaces where id = w;
  assert (select count(*) from consent_events) = 0, '워크스페이스 삭제 연쇄';
  raise notice 'import consent ledger ok';
end $$;
