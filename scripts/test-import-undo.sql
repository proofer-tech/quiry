-- 가져오기 되돌리기(20261228030000 부터 20261228120000 까지) 시험: 동의, 남길 고객, 값 되돌리기, 다시 가져오기, 미리 보기. 실행: sh scripts/test-import-undo.sh (postgres 17 필요)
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

\i supabase/migrations/20261228030000_import_undo.sql
-- 운영 스키마의 외래 키(고객을 지우면 식별값도 지워진다)
alter table contact_identities add foreign key (contact_id) references contacts(id) on delete cascade;
\i supabase/migrations/20261228030000_import_undo.sql

-- 뒤 마이그레이션이 cmd_import_undo 를 다시 만든다. 설문 가져오기(20261228120000)까지 적용한 상태를 시험한다
alter table forms add column status text not null default 'open', add column description text, add column submit_by text not null default 'anyone',
  add column done_message text not null default '접수', add column popup_close_seconds int, add column verify_contact boolean not null default false,
  add column one_per_person boolean not null default false, add column allow_draft boolean not null default false, add column notify_mode text not null default 'site',
  add column notify_config jsonb not null default '{}', add column header_source text not null default 'workspace', add column header_name text, add column header_icon text;
create table form_questions (id uuid primary key default gen_random_uuid(), form_id uuid references forms(id) on delete cascade, position int, kind text, key text, label text,
  required boolean default false, placeholder text, help_text text, hidden boolean default false, options jsonb default '[]',
  max_length int, display text not null default 'buttons', max_choices int, allow_other boolean not null default false, consent jsonb, unique (form_id, key));
\i supabase/migrations/20261204140000_form_import_cmd.sql
\i supabase/migrations/20261228040000_import_limit_notice.sql
\i supabase/migrations/20261228070000_import_mail_off_history.sql
\i supabase/migrations/20261228090000_import_sends.sql
\i supabase/migrations/20261228100000_import_conv_key.sql
\i supabase/migrations/20261228111000_import_resp_no_time.sql
\i supabase/migrations/20261228120000_import_form.sql

-- 비교용 상태: 고객(이름, 메모, 회원 번호, 임시 저장, 발송 끔), 동의 상태, 태그, 필드. id 대신 이름으로 본다
create function snap(w uuid) returns jsonb language sql as $$
  select jsonb_build_object(
    'contacts', (select jsonb_agg(jsonb_build_array(name, memo, external_id, draft, send_mail_off_at is not null) order by name, external_id) from contacts where workspace_id = w),
    'consents', (select jsonb_agg(jsonb_build_array(c.name, i.name, s.status) order by c.name, i.name) from consents s join contacts c on c.id = s.contact_id join consent_items i on i.id = s.item_id where s.workspace_id = w),
    'agreed', (select count(distinct contact_id) from consents where workspace_id = w and status = 'granted'),
    'tags', (select count(*) from contact_tag_links where workspace_id = w), 'fields', (select count(*) from contact_field_values where workspace_id = w),
    'idents', (select count(*) from contact_identities where workspace_id = w))
$$;

do $$
declare
  w uuid; a uuid; nt uuid; s1 uuid; imp uuid; r jsonb; p jsonb; before jsonb; first jsonb; n int; bad text; ops jsonb; setup_op jsonb; k text;
  imp_b uuid; imp_c uuid; ids jsonb;
  mail uuid; terms uuid; e_memo uuid; e_draft uuid; e_refused uuid; e_agreed uuid; e_touch uuid; snd uuid; conv uuid; frm uuid; other uuid; ev bigint;
  t0 timestamptz := now() - interval '100 days';
begin
  insert into accounts default values returning id into a;
  insert into accounts default values returning id into nt;
  insert into no_term values (nt);
  insert into workspaces (settings) values ('{}') returning id into w;
  insert into widgets (workspace_id, key) values (w, 'main') returning id into s1;
  select id into mail from consent_items where widget_id = s1 and template_key = 'marketing_email';
  insert into contacts (workspace_id, name, memo) values (w, '메모', '첫 줄') returning id into e_memo;
  insert into contacts (workspace_id) values (w) returning id into e_draft;
  insert into contacts (workspace_id, name) values (w, '거부') returning id into e_refused;
  insert into contacts (workspace_id, name) values (w, '전동의') returning id into e_agreed;
  insert into contacts (workspace_id, name) values (w, '그대로') returning id into e_touch;
  perform cmd_consent(w, a, 'withdraw', jsonb_build_object('contact_id', e_refused, 'item_id', mail, 'occurred_at', t0 - interval '10 days'));
  perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', e_agreed, 'item_id', mail, 'occurred_at', t0 - interval '10 days'));
  before := snap(w);

  setup_op := jsonb_build_object('t', 'setup', 'items', jsonb_build_array(jsonb_build_object('ref', 't', 'widget_id', s1, 'name', '이용약관')),
    'texts', jsonb_build_array(jsonb_build_object('ref', 'v1', 'item', 't', 'effective_on', '2025-03-01', 'body', '약관 본문')));
  -- 같은 파일을 두 번 쓸 수 있게 작업을 만든다
  ops := jsonb_build_array(setup_op) || (select jsonb_agg(jsonb_build_object('t', 'c_new', 'ref', x, 'name', x, 'emails', jsonb_build_array(x || '@x.com'),
      'tags', '["가져온"]'::jsonb, 'fields', '{"n:직책": "대표"}'::jsonb, 'consents', jsonb_build_array(
        jsonb_build_object('item_id', mail, 'kind', 'granted', 'at', t0), jsonb_build_object('item_ref', 't', 'text_ref', 'v1', 'kind', 'granted', 'at', t0))))
    from unnest(array['지움', '메일', '대화', '응답', '동의', '고침', '합침', '기기', '예정', '실패']) x)
    || jsonb_build_array(
      jsonb_build_object('t', 'c_upd', 'id', e_memo, 'fill', true, 'memo_add', '가져온 줄', 'external_id', 'E1'),
      jsonb_build_object('t', 'c_upd', 'id', e_draft, 'fill', true, 'name', '풀림', 'emails', '["d@x.com"]'::jsonb),
      jsonb_build_object('t', 'c_upd', 'id', e_refused, 'fill', true, 'consents', jsonb_build_array(jsonb_build_object('item_id', mail, 'kind', 'granted', 'at', t0))),
      jsonb_build_object('t', 'c_upd', 'id', e_agreed, 'fill', true, 'consents', jsonb_build_array(jsonb_build_object('item_id', mail, 'kind', 'withdrawn', 'at', t0))),
      jsonb_build_object('t', 'c_same', 'id', e_touch));

  -- 1) 가져오기, 되돌리기, 다시 가져오기
  imp := cmd_import_begin(a, w, 'contacts', '고객.csv');
  perform cmd_import_chunk(a, imp, 0, ops);
  perform cmd_import_finish(a, imp, 0);
  first := snap(w);
  p := cmd_import_undo_preview(a, imp);
  assert snap(w) = first and (select status from imports where id = imp) = 'applied', '미리 보기는 바꾸지 않는다';
  assert p = '{"remove_contacts": 10, "keep_contacts": 0, "revert_contacts": 2, "void_consents": 22}', p::text;
  r := cmd_import_undo(a, imp);
  assert (r->>'removed_contacts')::int = 10 and (r->>'kept_contacts')::int = 0 and (r->>'reverted_contacts')::int = 2 and (r->>'voided_consents')::int = 22, r::text;
  assert snap(w) = before, '되돌린 뒤: ' || snap(w)::text;
  assert (select draft from contacts where id = e_draft), '임시 저장';
  assert (select status from consents where contact_id = e_refused and item_id = mail) = 'withdrawn', '거부 유지';
  assert (select count(*) from consent_events where import_id = imp and undone_at is not null) = 22, '이력은 남는다';
  assert exists (select 1 from consent_items where widget_id = s1 and name = '이용약관') and (select count(*) from consent_texts) = 1, '항목과 문구는 남는다';
  assert (select count(*) from events where type = 'consent.voided' and payload->>'import_id' = imp::text and payload ?& array['item_id', 'event_id']
    and payload->>'imported' = 'true' and payload->>'visibility' = 'internal') = 22, 'consent.voided';
  assert (select payload->>'status' from events where type = 'consent.voided' and aggregate_id = e_agreed) = 'granted', '되돌린 뒤 상태';
  assert (select payload->>'status' from events where type = 'consent.voided' and aggregate_id = e_refused) = 'withdrawn', '거부 상태';
  assert (select count(*) from events where type = 'consent.voided' and payload->>'status' = 'none') = 20, '이력 없음';
  assert (select payload->>'voided_consents' = '22' and payload->>'kept_contacts' = '0' from events where type = 'import.undone' and aggregate_id = imp), 'import.undone';
  begin perform cmd_import_undo(a, imp); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'import_already_undone', bad;
  begin update consent_events set undone_at = null where import_id = imp; bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad <> 'no', '되돌림은 풀 수 없다';

  imp := cmd_import_begin(a, w, 'contacts', '고객.csv');
  perform cmd_import_chunk(a, imp, 0, ops);
  assert snap(w) = first, E'다시 가져오기\n' || snap(w)::text || E'\n' || first::text;

  -- 2) 멈춘(running) 가져오기 + 그 뒤 쓰인 고객
  select id into other from contacts where name = '메일';
  insert into sends (workspace_id, kind, subject) values (w, 'mail', 's') returning id into snd;
  insert into send_recipients (id, send_id, workspace_id, contact_id, email, status, sent_at) values (repeat('a', 16), snd, w, other, 'a@x.com', 'sent', now());
  insert into send_recipients (id, send_id, workspace_id, contact_id, email, status) select repeat('b', 16), snd, w, id, 'b@x.com', 'queued' from contacts where name = '예정';
  insert into send_recipients (id, send_id, workspace_id, contact_id, email, status) select repeat('c', 16), snd, w, id, 'c@x.com', 'failed' from contacts where name = '실패';
  insert into conversations (workspace_id, contact_id) select w, id from contacts where name = '대화';
  insert into forms (workspace_id, widget_id) values (w, s1) returning id into frm;
  insert into form_responses (form_id, workspace_id, contact_id, draft) select frm, w, id, false from contacts where name = '응답';
  perform cmd_consent(w, a, 'withdraw', jsonb_build_object('contact_id', (select id from contacts where name = '동의'), 'item_id', mail));
  perform emit_event(w, 'contact.updated', 'contact', (select id from contacts where name = '고침'), '{}', '{}');
  insert into contacts (workspace_id, name, merged_into) select w, '옛', id from contacts where name = '합침';
  insert into devices (workspace_id, contact_id) select w, id from contacts where name = '기기';
  update contacts set memo = E'첫 줄\r\n가져온 줄\r\n사람이 쓴 줄' where id = e_memo;
  perform emit_event(w, 'contact.updated', 'contact', e_memo, '{}', '{}');
  begin perform cmd_import_undo(nt, imp); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'forbidden:term.write', bad;
  first := snap(w);
  p := cmd_import_undo_preview(a, imp);
  assert snap(w) = first, '미리 보기';
  -- 남는 고객: 메일, 예정, 대화, 응답, 동의, 고침, 합침, 기기. 지우는 고객: 지움, 실패
  assert p->>'remove_contacts' = '2' and p->>'keep_contacts' = '8', p::text;
  r := cmd_import_undo(a, imp);
  assert r->>'removed_contacts' = p->>'remove_contacts' and r->>'kept_contacts' = p->>'keep_contacts'
    and r->>'reverted_contacts' = p->>'revert_contacts' and r->>'voided_consents' = p->>'void_consents', p::text || r::text;
  select string_agg(name, ',' order by name) into bad from contacts where import_id = imp;
  assert bad = (select string_agg(x, ',' order by x) from unnest(array['고침', '기기', '대화', '동의', '메일', '응답', '예정', '합침']) x), bad;
  assert (select memo from contacts where id = e_memo) = E'첫 줄\n사람이 쓴 줄', (select memo from contacts where id = e_memo);
  assert (select count(*) from consents where contact_id in (select id from contacts where import_id = imp)) = 1
    and (select status from consents where contact_id = (select id from contacts where name = '동의')) = 'withdrawn', '그 뒤 철회는 남는다';
  assert (select count(*) from contact_tag_links where contact_id in (select id from contacts where import_id = imp)) = 8
    and (select count(*) from contact_field_values where contact_id in (select id from contacts where import_id = imp)) = 8, '남는 고객의 태그와 필드';

  -- 3) import_id 열이 생기기 전의 이력(meta)과 24시간
  imp := cmd_import_begin(a, w, 'contacts', '옛.csv');
  perform set_config('quiry.consent_cmd', '1', true);
  insert into consent_events (workspace_id, contact_id, item_id, kind, source, meta, occurred_at)
  values (w, e_touch, mail, 'granted', 'import', jsonb_build_object('import_id', imp), t0) returning id into ev;
  perform consent_recompute(w, e_touch, mail);
  execute format('create or replace function consent_import_legacy_max() returns bigint language sql immutable as %L', format('select %s::bigint', ev));
  assert cmd_import_undo_preview(a, imp)->>'void_consents' = '1', '옛 이력';
  update imports set created_at = now() - interval '25 hours' where id = imp;
  begin perform cmd_import_undo_preview(a, imp); bad := 'no'; exception when others then bad := sqlerrm; end;
  assert bad = 'import_undo_expired', bad;
  update imports set created_at = now() where id = imp;
  perform cmd_import_undo(a, imp);
  assert not exists (select 1 from consents where contact_id = e_touch), '옛 이력도 되돌린다';

  -- 4) 다른 가져오기가 값을 채운 새 고객: B 가 채우면 남고, 바뀐 것이 없거나(same) 채운 가져오기를 먼저 되돌렸으면 지운다
  imp := cmd_import_begin(a, w, 'contacts', 'A.csv');
  perform cmd_import_chunk(a, imp, 0, (select jsonb_agg(jsonb_build_object('t', 'c_new', 'ref', x, 'emails', jsonb_build_array(x || '@y.com'), 'memo', 'A 메모', 'tags', '["A태그"]'::jsonb))
    from unnest(array['채움', '태그만', '같음', '이어짐', '먼저']) x) || jsonb_build_array(jsonb_build_object('t', 'c_new', 'ref', '임시', 'memo', '임시 A')));
  perform cmd_import_finish(a, imp, 0);
  assert (select draft from contacts where import_id = imp and memo = '임시 A'), '이름도 연락처도 없는 새 고객';
  select jsonb_object_agg(split_part(value, '@', 1), contact_id) into ids from contact_identities where value like '%@y.com';
  ids := ids || jsonb_build_object('임시', (select id from contacts where import_id = imp and memo = '임시 A'));
  imp_b := cmd_import_begin(a, w, 'contacts', 'B.csv');
  perform cmd_import_chunk(a, imp_b, 0, jsonb_build_array(
    jsonb_build_object('t', 'c_upd', 'id', ids->>'채움', 'fill', true, 'name', 'B 이름', 'memo_add', 'B 메모', 'phones', '["+821012345678"]'::jsonb,
      'tags', '["B태그"]'::jsonb, 'fields', '{"n:부서": "영업"}'::jsonb, 'sites', jsonb_build_array(s1)),
    jsonb_build_object('t', 'c_upd', 'id', ids->>'태그만', 'fill', true, 'tags', '["B태그"]'::jsonb),
    jsonb_build_object('t', 'c_upd', 'id', ids->>'임시', 'fill', true, 'name', 'B 풀림'),
    jsonb_build_object('t', 'c_upd', 'id', ids->>'같음', 'fill', true, 'memo', '안 쓰임', 'tags', '["A태그"]'::jsonb),
    jsonb_build_object('t', 'c_same', 'id', ids->>'이어짐')));
  perform cmd_import_finish(a, imp_b, 0);
  imp_c := cmd_import_begin(a, w, 'contacts', 'C.csv');
  perform cmd_import_chunk(a, imp_c, 0, jsonb_build_array(jsonb_build_object('t', 'c_upd', 'id', ids->>'먼저', 'fill', true, 'name', 'C 이름')));
  perform cmd_import_finish(a, imp_c, 0);
  select jsonb_object_agg(k.key, c.outcome) into p from jsonb_each_text(ids) k join import_contacts c on c.contact_id = k.value::uuid and c.import_id in (imp_b, imp_c);
  assert p = '{"채움": "filled", "태그만": "filled", "임시": "undraft", "같음": "same", "이어짐": "same", "먼저": "filled"}', p::text;
  assert cmd_import_undo_preview(a, imp) @> '{"remove_contacts": 2, "keep_contacts": 4}', 'C 를 되돌리기 전에는 넷이 남는다';
  perform cmd_import_undo(a, imp_c);
  p := cmd_import_undo_preview(a, imp);
  assert p @> '{"remove_contacts": 3, "keep_contacts": 3}', p::text;
  r := cmd_import_undo(a, imp);
  assert r->'removed_contacts' = p->'remove_contacts' and r->'kept_contacts' = p->'keep_contacts', p::text || r::text;
  select string_agg(k.key, ',' order by k.key) into bad from jsonb_each_text(ids) k join contacts c on c.id = k.value::uuid;
  assert bad = (select string_agg(x, ',' order by x) from unnest(array['채움', '태그만', '임시']) x), bad;
  other := (ids->>'채움')::uuid;
  assert (select name = 'B 이름' and memo = E'A 메모\nB 메모' from contacts where id = other), 'B 의 이름과 메모';
  assert (select count(*) from contact_identities where contact_id = other and value in ('+821012345678', '채움@y.com')) = 2, 'B 의 휴대폰';
  assert (select count(*) from contact_tag_links l join contact_tags t on t.id = l.tag_id where l.contact_id = other and t.name in ('A태그', 'B태그')) = 2, '태그';
  assert (select value from contact_field_values where contact_id = other) = '영업', '필드 값';
  assert exists (select 1 from contact_sites where contact_id = other and widget_id = s1), '사이트';
  assert exists (select 1 from contact_tag_links l join contact_tags t on t.id = l.tag_id where l.contact_id = (ids->>'태그만')::uuid and t.name = 'B태그'), '태그만 채운 고객';
  assert (select name from contacts where id = (ids->>'임시')::uuid) = 'B 풀림', '임시 저장이 풀린 고객';

  -- 1만 명 되돌리기(티켓 b1ac3034): 함수의 시간 제한과 외래 키 색인이 없으면 API 에서 statement timeout 이 난다
  assert (select 'statement_timeout=55s' = any(proconfig) from pg_proc where oid = 'public.cmd_import_undo(uuid,uuid)'::regprocedure), '되돌리기의 시간 제한';
  assert to_regclass('public.contacts_merged_into_idx') is not null and to_regclass('public.contact_identities_contact_idx') is not null, '고객 삭제 색인';

  raise notice 'import undo ok';
end $$;
