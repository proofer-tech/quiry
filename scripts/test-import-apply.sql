-- 가져오기 반영(20261228020000) 시험: 한도, setup, fill 과 memo_add, import_contacts, 동의 권한과 이벤트 표시, counts. 실행: sh scripts/test-import-apply.sh (postgres 17 필요)
create extension if not exists pgcrypto;
create role authenticated; create role anon; create role service_role bypassrls;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces (id uuid primary key default gen_random_uuid(), plan text default 'free', settings jsonb default '{}', contact_locked_at timestamptz);
create table accounts (id uuid primary key default gen_random_uuid());
create table widgets (id uuid primary key default gen_random_uuid(), workspace_id uuid, key text, show_in_app boolean, page_slug text, created_at timestamptz default now(), unique (id, workspace_id));
create table memberships (workspace_id uuid, account_id uuid);
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, memo text, external_id text, merged_into uuid, locked_at timestamptz, last_seen_at timestamptz, created_at timestamptz default now(), deleted_at timestamptz);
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
create table no_term (account_id uuid);
create function account_has_permission(a uuid, w uuid, k text) returns boolean language sql as $$ select not (k = 'term.write' and exists (select 1 from no_term where account_id = a)) $$;
create function plan_value(ws uuid, k text) returns bigint language sql as $$ select (settings->>'limit')::bigint from workspaces where id = ws $$;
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
\i supabase/migrations/20261204120000_form_responses_import.sql
\i supabase/migrations/20261206020000_contact_tags.sql
\i supabase/migrations/20261206030000_contact_tags_cmd.sql
\i supabase/migrations/20261206040000_import_tags_fields.sql
\i supabase/migrations/20261207010000_send.sql
\i supabase/migrations/20261214055000_consent_tables.sql
\i supabase/migrations/20261214060000_consent_cmd.sql
\i supabase/migrations/20261214070000_consent_item_seed.sql
\i supabase/migrations/20261214080000_consent_publish_note.sql
\i supabase/migrations/20261216000000_consent_follow_merge.sql
\i supabase/migrations/20261216010000_consent_publish_backdated.sql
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

\i supabase/migrations/20261213110000_contact_draft.sql
\i supabase/migrations/20261223070000_import_mail_off.sql
\i supabase/migrations/20261227000000_import_chunk_alias.sql
\i supabase/migrations/20261228010000_import_consent_ledger.sql
\i supabase/migrations/20261228020000_import_apply.sql
\i supabase/migrations/20261228020000_import_apply.sql
\i supabase/migrations/20261228070000_import_mail_off_history.sql
\i supabase/migrations/20261228070000_import_mail_off_history.sql
\i supabase/migrations/20261228140000_import_same_file.sql
\i supabase/migrations/20261228140000_import_same_file.sql

do $$
declare
  w uuid; a uuid; nt uuid; s1 uuid; imp uuid; imp2 uuid; r jsonb; j_setup jsonb; ops jsonb; n int; bad text;
  c1 uuid; c2 uuid; c3 uuid; c4 uuid; cn uuid; mail uuid; terms uuid; txt uuid; k text;
  t0 timestamptz := now() - interval '100 days';
begin
  assert (select count(*) from pg_proc where proname = 'cmd_import_begin') = 1, '옛 시그니처가 남지 않는다';
  insert into accounts default values returning id into a;
  insert into accounts default values returning id into nt;
  insert into no_term values (nt);
  insert into workspaces (settings) values ('{"limit": 1000}') returning id into w;
  insert into widgets (workspace_id, key) values (w, 'main') returning id into s1;
  select id into mail from consent_items where widget_id = s1 and template_key = 'marketing_email';

  -- 1) 한도: contacts_unlock 과 같은 조건(병합, 임시 저장, 삭제는 세지 않음)
  insert into contacts (workspace_id, name) select w, 'x' || g from generate_series(1, 997) g;
  insert into contacts (workspace_id) values (w);
  insert into contacts (workspace_id, name, deleted_at) values (w, '지운', now());
  select id into c1 from contacts where name = 'x1';
  insert into contacts (workspace_id, name, merged_into) values (w, '합친', c1);
  foreach k in array array['contacts', 'conversations'] loop
    perform cmd_import_begin(a, w, k, 'f.csv', p_new => 3);
    begin perform cmd_import_begin(a, w, k, 'f.csv', p_new => 4); bad := 'no';
    exception when others then bad := sqlerrm; end;
    assert bad = 'over_limit:1001:1000', k || ' ' || bad;
  end loop;
  insert into forms (workspace_id, widget_id) values (w, s1) returning id into c2;
  begin perform cmd_import_begin(a, w, 'form_responses', 'f.csv', p_form => c2, p_new => 4); bad := 'no';
  exception when others then bad := sqlerrm; end;
  assert bad = 'over_limit:1001:1000', '응답 ' || bad;
  update workspaces set settings = '{}' where id = w;
  perform cmd_import_begin(a, w, 'contacts', 'f.csv', p_new => 100000);
  -- 예전 호출(뒤 인자 없음)은 그대로 돈다
  imp := cmd_import_begin(p_account => a, p_ws => w, p_kind => 'contacts', p_file => '옛.csv', p_via => 'console', p_form => null);
  delete from contacts where workspace_id = w;

  -- 2) setup, fill, memo_add, import_contacts, 동의
  insert into contacts (workspace_id, name, memo) values (w, '기존', '첫 줄') returning id into c1;
  insert into contacts (workspace_id, name) values (w, '그대로') returning id into c2;
  insert into contacts (workspace_id) values (w) returning id into c3;  -- 임시 저장
  insert into contacts (workspace_id, name, send_mail_off_at) values (w, '거부', now()) returning id into c4;
  imp := cmd_import_begin(a, w, 'contacts', '고객.csv', p_token => gen_random_uuid(), p_expires => now() + interval '1 day', p_sha256 => 'abc', p_rows => 5, p_new => 2);
  assert (select file_sha256 = 'abc' and file_rows = 5 and plan_token is not null and account_id = a from imports where id = imp), '파일 정보';
  j_setup := jsonb_build_object('t', 'setup',
    'items', jsonb_build_array(jsonb_build_object('ref', 'm', 'widget_id', s1, 'template_key', 'marketing_email', 'name', '다른 이름'),
      jsonb_build_object('ref', 't', 'widget_id', s1, 'template_key', null, 'name', '이용약관')),
    'texts', jsonb_build_array(jsonb_build_object('ref', 'v1', 'item', 't', 'effective_on', '2025-03-01', 'body', '약관 본문')));
  ops := jsonb_build_array(j_setup, jsonb_build_object('t', 'c_new', 'ref', 'n1', 'name', '새', 'emails', '["n1@x.com"]'::jsonb, 'tags', '["가져온"]'::jsonb,
    'consents', jsonb_build_array(jsonb_build_object('item_ref', 't', 'text_ref', 'v1', 'kind', 'granted', 'at', t0, 'meta', '{"date_column": "가입일", "subject_ip": "1.2.3.4"}'::jsonb))));

  begin perform cmd_import_chunk(nt, imp, 0, ops); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'forbidden:term.write', '권한 ' || bad;
  begin perform cmd_import_chunk(nt, imp, 0, jsonb_build_array(ops->1)); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'forbidden:term.write', '동의만 ' || bad;

  r := cmd_import_chunk(a, imp, 0, ops);
  assert (r->>'items_created')::int = 1 and (r->>'texts_created')::int = 1 and (r->>'consents_saved')::int = 1, r::text;
  r := cmd_import_chunk(a, imp, 0, ops);
  assert (r->>'replay')::boolean, '재전송';
  assert (select count(*) from consent_items where widget_id = s1 and name = '이용약관') = 1 and (select count(*) from consent_texts) = 1, '한 번만 만든다';
  select id into terms from consent_items where widget_id = s1 and name = '이용약관';
  select id into txt from consent_texts where item_id = terms;
  assert (select published_at is not null and deploy_note = '가져오기로 옮긴 문구' and notify = 'none' and notify_at is null and published_by = a
    and version = '20250301-1' and body_sha256 <> '' from consent_texts where id = txt), '배포본';
  assert (select setup->'items'->>'m' = mail::text and setup->'item_names' = '["이용약관"]' from imports where id = imp), '있는 템플릿 항목은 그대로 쓴다';
  select id into cn from contacts where name = '새';
  assert (select e.text_id = txt and e.import_id = imp and e.meta->>'date_column' = '가입일' and e.meta->>'subject_ip' = '1.2.3.4'
    and e.meta->>'file_name' = '고객.csv' and e.meta ? 'imported_at' from consent_events e where e.contact_id = cn), '동의 meta';

  ops := jsonb_build_array(
    -- 빈칸 채우기: 그 사이 값이 생긴 칸은 덮지 않는다
    jsonb_build_object('t', 'c_upd', 'id', c1, 'fill', true, 'name', '덮기', 'external_id', 'E1', 'memo_add', '둘째 줄', 'fields', '{"n:직책": "대표"}'::jsonb),
    jsonb_build_object('t', 'c_same', 'id', c2),
    jsonb_build_object('t', 'c_upd', 'id', c3, 'fill', true, 'name', '풀림', 'memo', '새 메모', 'memo_add', '새 메모'),  -- 빈 메모: 앱은 memo 와 memo_add 를 함께 보낸다
    -- 새 문구를 뒤 조각이 ref 로 찾는다
    jsonb_build_object('t', 'c_upd', 'id', c4, 'fill', true, 'consents', jsonb_build_array(
      jsonb_build_object('item_ref', 'm', 'kind', 'granted', 'at', t0), jsonb_build_object('item_ref', 't', 'text_ref', 'v1', 'kind', 'granted', 'at', t0))));
  r := cmd_import_chunk(a, imp, 1, ops);
  assert (select name = '기존' and external_id = 'E1' and memo = E'첫 줄\n둘째 줄' from contacts where id = c1), '빈칸만';
  assert (select after->>'memo_added' = '둘째 줄' and before->>'memo' = '첫 줄' and before->>'draft' = 'false' from import_changes where import_id = imp and contact_id = c1), 'memo_added';
  assert (select c.memo = '새 메모' and h.after->>'memo_added' = '새 메모' from contacts c join import_changes h on h.contact_id = c.id and h.import_id = imp where c.id = c3), '빈 메모의 memo_added';
  assert (select before->>'draft' = 'true' from import_changes where import_id = imp and contact_id = c3), 'before.draft';
  assert (r->>'consents_saved')::int = 2, r::text;
  assert (select history_only from consent_events where contact_id = c4 and item_id = mail), '거부한 고객은 이력으로만';
  -- 같은 가져오기의 두 번째 덧붙임, 이미 있는 내용, 값이 있는 추가 필드, 같은 동의
  r := cmd_import_chunk(a, imp, 2, jsonb_build_array(
    jsonb_build_object('t', 'c_upd', 'id', c1, 'fill', true, 'memo_add', '둘째 줄', 'fields', '{"n:직책": "사원"}'::jsonb),
    jsonb_build_object('t', 'c_upd', 'id', c1, 'fill', true, 'memo_add', '셋째 줄'),
    jsonb_build_object('t', 'c_upd', 'id', c4, 'consents', jsonb_build_array(jsonb_build_object('item_ref', 't', 'text_ref', 'v1', 'kind', 'granted', 'at', t0)))));
  assert (select memo = E'첫 줄\n둘째 줄\n셋째 줄' from contacts where id = c1), '중복 메모 없음';
  assert (select after->>'memo_added' = E'둘째 줄\n셋째 줄' and before->>'memo' = '첫 줄' from import_changes where import_id = imp and contact_id = c1), '덧붙인 글 누적';
  assert (select value from contact_field_values where contact_id = c1) = '대표', '추가 필드 덮지 않음';
  assert (r->>'consents_existing')::int = 1, r::text;

  assert (select count(*) from import_contacts where import_id = imp) = 5, '가져온 고객 수';
  assert (select jsonb_object_agg(contact_id, outcome) from import_contacts where import_id = imp)
    = jsonb_build_object(cn, 'new', c1, 'filled', c2, 'same', c3, 'undraft', c4, 'same'), (select jsonb_object_agg(contact_id, outcome)::text from import_contacts where import_id = imp);

  r := cmd_import_finish(a, imp, 0);
  assert r->'item_names' = '["이용약관"]' and (r->>'consents_saved')::int = 3 and (r->>'consents_existing')::int = 1 and (r->>'withdrawals_saved')::int = 0
    and (r->>'items_created')::int = 1 and (r->>'texts_created')::int = 1, r::text;
  assert (select payload ?& array['consents_saved', 'withdrawals_saved', 'consents_existing', 'items_created', 'texts_created'] and not payload ? 'item_names'
    from events where type = 'import.applied' and aggregate_id = imp), 'import.applied counts';
  select string_agg(distinct type, ',') into bad from events where type not like 'import.%' and type <> 'consent.item_created' and payload->>'import_id' = imp::text and not payload ? 'imported';
  assert bad is null, '표시 없는 이벤트: ' || bad;
  select string_agg(distinct type, ',') into bad from events where (type like 'contact%' or type like 'consent.%') and coalesce(payload->>'import_id', '') <> imp::text
    and type not in ('contact_field.deleted') and not (type = 'consent.item_created' and aggregate_id <> terms);
  assert bad is null, 'import_id 없는 이벤트: ' || bad;

  -- 이번에 발송 메일을 끄는 고객: 광고 메일 동의는 이력으로만, 이용약관 동의는 저장한다
  imp2 := cmd_import_begin(a, w, 'contacts', '끄기.csv');
  perform cmd_import_chunk(a, imp2, 0, jsonb_build_array(jsonb_build_object('t', 'c_new', 'ref', 'off', 'name', '끄는', 'emails', '["off@x.com"]'::jsonb,
    'mail_off', '{"at": null}'::jsonb, 'consents', jsonb_build_array(jsonb_build_object('item_id', mail, 'kind', 'granted', 'at', t0), jsonb_build_object('item_id', terms, 'kind', 'granted', 'at', t0)))));
  select id into c4 from contacts where name = '끄는';
  assert (select send_mail_off_at is not null from contacts where id = c4), '끈다';
  assert (select history_only from consent_events where contact_id = c4 and item_id = mail), '이번에 끄는 고객도 이력으로만';
  assert (select array_agg(item_id) from consents where contact_id = c4) = array[terms], '이용약관만 지금 상태';

  -- 3) 대화와 응답: 맞은 고객도 잇는다. fill 이 없는 작업은 덮어쓴다
  imp2 := cmd_import_begin(a, w, 'conversations', '대화.csv');
  perform cmd_import_chunk(nt, imp2, 0, jsonb_build_array(
    jsonb_build_object('t', 'c_upd', 'id', c2, 'name', '덮음'),
    jsonb_build_object('t', 'conv', 'contact', c1, 'status', 'closed', 'msgs', jsonb_build_array(jsonb_build_object('s', 'contact', 'k', 'message', 'b', '안녕', 'at', t0)))));
  assert (select name from contacts where id = c2) = '덮음', 'fill 없으면 덮어쓴다';
  assert (select count(*) from import_contacts where import_id = imp2) = 2, '대화 고객';
  raise notice 'import apply ok';
end $$;

-- 5) 같은 파일(20261228140000): 계획을 만든 뒤 시작했거나 끝난 같은 파일의 가져오기가 있으면 거절한다
do $$
declare w uuid; w2 uuid; a uuid; f1 uuid; f2 uuid; imp uuid; imp2 uuid; tok uuid := gen_random_uuid(); n int; bad text;
  before timestamptz := now() - interval '1 minute'; after timestamptz := now() + interval '1 second';
begin
  insert into accounts default values returning id into a;
  insert into workspaces default values returning id into w;
  insert into workspaces default values returning id into w2;
  insert into forms (workspace_id, title) values (w, '하나') returning id into f1;
  insert into forms (workspace_id, title) values (w, '둘') returning id into f2;
  imp := cmd_import_begin(a, w, 'contacts', 'a.csv', p_token => tok, p_sha256 => 'h', p_planned => before);
  -- A 가 첫 조각만 반영한 상태(running)와 끝난 상태(applied) 모두
  for n in 1..2 loop
    begin perform cmd_import_begin(a, w, 'contacts', 'b.csv', p_token => gen_random_uuid(), p_sha256 => 'h', p_planned => before); bad := 'no'; exception when others then bad := sqlerrm; end;
    assert bad = 'import_same_file', n || ' ' || bad;
    update imports set status = 'applied', applied_at = now() where id = imp;
  end loop;
  assert (select count(*) from imports where workspace_id = w) = 1, '거절은 기록을 만들지 않는다';
  -- 같은 토큰의 0번이 겹쳐 오면 같은 가져오기
  assert cmd_import_begin(a, w, 'contacts', 'a.csv', p_token => tok, p_sha256 => 'h', p_planned => before) = imp, '같은 계획';
  -- A 를 planned 앞에서 시작했고 planned 뒤에 끝났으면 거절(미리 보기가 반쯤 반영된 것을 봤다)
  update imports set created_at = now() - interval '2 minutes' where id = imp;
  begin perform cmd_import_begin(a, w, 'contacts', 'b.csv', p_sha256 => 'h', p_planned => before); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'import_same_file', '끝난 시각 ' || bad;
  -- 거절하지 않는 것: A 뒤에 만든 계획, 다른 파일, 다른 워크스페이스, 다른 종류, 예전 호출
  perform cmd_import_begin(a, w, 'contacts', 'b.csv', p_sha256 => 'h', p_planned => after);
  delete from imports where workspace_id = w and id <> imp;
  perform cmd_import_begin(a, w, 'contacts', 'b.csv', p_sha256 => 'other', p_planned => before);
  perform cmd_import_begin(a, w2, 'contacts', 'b.csv', p_sha256 => 'h', p_planned => before);
  perform cmd_import_begin(a, w, 'conversations', 'b.csv', p_sha256 => 'h', p_planned => before);
  perform cmd_import_begin(a, w, 'contacts', 'b.csv', p_sha256 => 'h');
  -- 설문 응답은 설문까지 본다
  delete from imports where workspace_id = w;
  perform cmd_import_begin(a, w, 'form_responses', 'r.csv', p_form => f1, p_sha256 => 'h', p_planned => before);
  perform cmd_import_begin(a, w, 'form_responses', 'r.csv', p_form => f2, p_sha256 => 'h', p_planned => before);
  begin perform cmd_import_begin(a, w, 'form_responses', 'r.csv', p_form => f1, p_sha256 => 'h', p_planned => before); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'import_same_file', '설문 ' || bad;
  -- A 를 되돌렸으면 거절하지 않는다
  update imports set status = 'undone' where workspace_id = w and form_id = f1;
  perform cmd_import_begin(a, w, 'form_responses', 'r.csv', p_form => f1, p_sha256 => 'h', p_planned => before);
  assert (select count(*) from pg_proc where proname = 'cmd_import_begin') = 1, '옛 시그니처가 남지 않는다';
  raise notice 'import same file ok';
end $$;
