-- scripts/test-contacts-page.sh 의 시드와 청소. 로컬 QA DB 전용. 워크스페이스 d1, 고객 420명.
-- 값은 n 을 서로 다른 수로 나눈 나머지로 정해 조건끼리 고르게 겹친다.
\set W '''d1000000-0000-4000-8000-0000000000d1'''
\set OWNER '''d2000000-0000-4000-8000-0000000000d2'''
\set LIMITED '''d3000000-0000-4000-8000-0000000000d3'''
\set ASSIGNED '''d4000000-0000-4000-8000-0000000000d4'''
\set NOCONV '''d5000000-0000-4000-8000-0000000000d5'''
\set S1 '''d6000000-0000-4000-8000-0000000000d6'''
\set S2 '''d7000000-0000-4000-8000-0000000000d7'''
\set G2 '''d8000000-0000-4000-8000-0000000000d8'''
\set GA '''d9000000-0000-4000-8000-0000000000d9'''
\set GC '''da000000-0000-4000-8000-0000000000da'''
\set T1 '''e1000000-0000-4000-8000-0000000000e1'''
\set T2 '''e2000000-0000-4000-8000-0000000000e2'''
\set FT '''e3000000-0000-4000-8000-0000000000e3'''
\set FN '''e4000000-0000-4000-8000-0000000000e4'''
\set FD '''e5000000-0000-4000-8000-0000000000e5'''
\set FS '''e6000000-0000-4000-8000-0000000000e6'''
\set FL '''e7000000-0000-4000-8000-0000000000e7'''
\set ITEM '''e8000000-0000-4000-8000-0000000000e8'''
\set ITEM2 '''e9000000-0000-4000-8000-0000000000e9'''
\set V1 '''ea000000-0000-4000-8000-0000000000ea'''
\set V2 '''eb000000-0000-4000-8000-0000000000eb'''
\set IMP '''ec000000-0000-4000-8000-0000000000ec'''
select :'step' = 'seed' as seed \gset
begin;
set local quiry.consent_cmd = '1';
\if :seed
create temp table n on commit drop as select g as n, md5('contacts-page-' || g)::uuid as id from generate_series(1, 420) g;
insert into auth.users (id, email) values (:OWNER, 'cpage-owner@quiry.test'), (:LIMITED, 'cpage-limited@quiry.test'), (:ASSIGNED, 'cpage-assigned@quiry.test'), (:NOCONV, 'cpage-noconv@quiry.test');
insert into accounts (id, email, name) values (:OWNER, 'cpage-owner@quiry.test', 'o'), (:LIMITED, 'cpage-limited@quiry.test', 'l'), (:ASSIGNED, 'cpage-assigned@quiry.test', 'a'), (:NOCONV, 'cpage-noconv@quiry.test', 'n')
  on conflict (id) do nothing;
insert into workspaces (id, slug, name, plan, owner_account_id, settings) values (:W, 'contacts-page', 'cp', 'partner', :OWNER, '{"services":{"send":true}}');
insert into widgets (id, workspace_id, key, name, page_slug, allowed_origins) values
  (:S1, :W, 'one', 'one', 'contacts-page-one', '{}'), (:S2, :W, 'two', 'two', 'contacts-page-two', '{}');
insert into memberships (workspace_id, account_id, status, contact_columns) values
  (:W, :OWNER, 'active', array[:FT, :FN]::uuid[]), (:W, :LIMITED, 'active', '{}'), (:W, :ASSIGNED, 'active', '{}'), (:W, :NOCONV, 'active', '{}')
  on conflict (workspace_id, account_id) do update set contact_columns = excluded.contact_columns;
-- 로컬 QA DB 에는 권한 키 표가 비어 있을 수 있다. 여기서 더한 것만 청소 때 지운다
insert into permissions (key, area, description, scope) select k, split_part(k, '.', 1), 'test-contacts-page', 'site'
  from unnest(array['contact.read', 'contact.pii.read', 'conversation.read.all', 'conversation.read.assigned']) k on conflict (key) do nothing;
insert into permission_groups (id, workspace_id, name, site_scope) values (:G2, :W, 'two only', 'selected'), (:GA, :W, 'assigned one', 'selected'), (:GC, :W, 'contacts only', 'all');
insert into permission_group_items (group_id, permission_key) values (:G2, 'contact.read'), (:G2, 'contact.pii.read'), (:G2, 'conversation.read.all'), (:GA, 'conversation.read.assigned'), (:GA, 'contact.read'), (:GC, 'contact.read');
insert into permission_group_sites (group_id, widget_id, workspace_id) values (:G2, :S2, :W), (:GA, :S1, :W);
insert into membership_groups (workspace_id, account_id, group_id) values (:W, :LIMITED, :G2), (:W, :ASSIGNED, :GA), (:W, :NOCONV, :GC);

insert into imports (id, workspace_id, kind, file_name, account_id, via, status, counts) values (:IMP, :W, 'contacts', 'a.csv', :OWNER, 'console', 'applied', '{}');
-- 이름: 한글, 영문 대소문자, 숫자, 기호, 다른 문자, 같은 이름. 5의 배수는 이름이 없어 연락처가 표시 이름이 된다
insert into contacts (id, workspace_id, name, external_id, source, import_id, last_seen_at, created_at)
select id, :W,
  case when n % 5 = 0 then null else (array['김하늘', '김 하늘', '가나다', '박보검', 'alice', 'Alice', 'ALICE2', 'bob', 'Zoe', 'émile', 'emile', '_under', '-dash', '#1', '10번', '2번', '王小明', 'さくら', 'ㄱㄴ', '😀 웃음', 'O''Brien', 'a b', 'ab', 'a-b', '하늘%'])[n % 25 + 1] || case when n % 3 = 0 then '' else ' ' || (n % 7) end end,
  case when n % 9 = 0 then 'M-' || lpad(n::text, 4, '0') end,
  case when n % 11 = 0 then 'channeltalk' else 'quiry' end,
  case when n % 8 = 0 then :IMP::uuid end,
  case when n % 6 = 0 then null else now() - (n * 7 || ' hours')::interval - interval '1 minute' end,
  now() - ((n * 37) % 2900 || ' hours')::interval - interval '3 minutes'
from n;
insert into import_contacts (import_id, contact_id, outcome) select :IMP, id, 'new' from n where n % 8 = 0;
-- 연락처: 이메일, 국내 휴대폰, 지역번호, 해외 번호. 13의 배수는 연락처가 없다
insert into contact_identities (workspace_id, contact_id, kind, value, verified_at, bounced_at)
select :W, id, 'email', case when n % 17 = 0 then 'Shared' when n % 2 = 0 then 'user' else 'ab' end || case when n % 17 = 0 then '' else n::text end || '@example.com',
  case when n % 34 <> 0 and n % 4 = 0 then now() end, case when n % 10 = 3 then now() end
from n where n % 13 <> 0 and n % 3 <> 1;
insert into contact_identities (workspace_id, contact_id, kind, value, verified_at)
select :W, id, 'phone', (array['+8210', '+822', '+8231', '+82505', '+1415', '+8190', '+4420', '+85291', '+79', '+3912'])[n % 10 + 1] || lpad((n * 7919 % 10000000)::text, case when n % 10 in (1, 3) then 7 else 8 end, '0'),
  case when n % 14 = 0 then now() end
from n where n % 13 <> 0 and n % 3 <> 0;
insert into contact_sites (workspace_id, contact_id, widget_id) select :W, id, :S1 from n where n % 4 <> 0;
insert into contact_sites (workspace_id, contact_id, widget_id) select :W, id, :S2 from n where n % 3 = 0 on conflict do nothing;
-- 문의: 상태, 담당, 마지막 발신자, 사이트 없는 옛 문의
insert into conversations (id, workspace_id, contact_id, widget_id, status, assignee_account_id, last_message_sender, last_message_at, created_at)
select md5('cpage-conv-' || n || '-' || k)::uuid, :W, id, case when (n + k) % 7 = 0 then null when (n + k) % 3 = 0 then :S2::uuid else :S1::uuid end,
  (array['open', 'open', 'snoozed', 'closed', 'closed'])[(n + k * 2) % 5 + 1],
  case (n + k) % 6 when 0 then :OWNER::uuid when 1 then :ASSIGNED::uuid when 2 then :LIMITED::uuid end,
  case when (n + k) % 2 = 0 then 'contact' else 'operator' end,
  now() - ((n * 13 + k * 101) % 3000 || ' hours')::interval, now() - ((n * 13 + k * 101) % 3000 + 5 || ' hours')::interval
from n, generate_series(1, 3) k where n % 3 >= k - 1 and n % 19 <> 0;
insert into messages (workspace_id, conversation_id, sender_type, body)
select :W, md5('cpage-conv-' || n || '-1')::uuid, 'contact', case when n % 2 = 0 then '환불 문의 a_b ' || n else 'Refund please (100%) ' || n end from n where n % 23 = 0 and n % 19 <> 0;
insert into contact_tags (id, workspace_id, name, color) values (:T1, :W, 'vip', 'sky'), (:T2, :W, '단골', 'red');
insert into contact_tag_links (workspace_id, contact_id, tag_id) select :W, id, :T1 from n where n % 4 = 1;
insert into contact_tag_links (workspace_id, contact_id, tag_id) select :W, id, :T2 from n where n % 6 in (1, 2);
insert into contact_field_defs (id, workspace_id, name, kind, options, position) values
  (:FT, :W, 'memo', 'text', null, 1), (:FN, :W, 'amount', 'number', null, 2), (:FD, :W, 'joined', 'date', null, 3), (:FS, :W, 'grade', 'select', '{A,B}', 4), (:FL, :W, 'site', 'link', null, 5);
insert into contact_field_values (workspace_id, contact_id, field_id, value) select :W, id, :FT, case when n % 2 = 0 then '강남 Loop' else '부산' end || n from n where n % 3 = 0;
insert into contact_field_values (workspace_id, contact_id, field_id, value) select :W, id, :FN, case when n % 31 = 0 then 'abc' when n % 7 = 0 then '-3.5' else (n % 50)::text end from n where n % 2 = 0;
insert into contact_field_values (workspace_id, contact_id, field_id, value) select :W, id, :FD, to_char(date '2026-01-01' + (n % 300), 'YYYY-MM-DD') from n where n % 5 < 3;
insert into contact_field_values (workspace_id, contact_id, field_id, value) select :W, id, :FS, case when n % 2 = 0 then 'A' else 'B' end from n where n % 7 < 4;
insert into contact_field_values (workspace_id, contact_id, field_id, value) select :W, id, :FL, 'https://Example.com/' || n from n where n % 9 < 2;
update contacts set send_mail_off_at = now() where id in (select id from n where n % 12 = 5);
-- 합친 고객, 지운 고객, 잠긴 고객
update contacts set merged_into = md5('contacts-page-1')::uuid where id in (select id from n where n % 101 = 0);
update contacts set deleted_at = now() where id in (select id from n where n % 103 = 0);
update contacts set locked_at = now() where id in (select id from n where n % 15 = 2);
-- 위젯을 만드는 트리거가 가드 설정을 비우므로 여기서 다시 켠다
set local quiry.consent_cmd = '1';
insert into consent_items (id, workspace_id, widget_id, name, template_key) values (:ITEM, :W, :S1, 'item', null), (:ITEM2, :W, :S2, 'mail', 'marketing_email')
  on conflict (widget_id, template_key) where template_key is not null do update set id = excluded.id;
insert into consent_texts (id, workspace_id, item_id, effective_on, seq, version, body, body_sha256, published_at, deploy_note) values
  (:V1, :W, :ITEM2, '2026-01-01', 1, 'v1', 'a', 'a', now(), 'first'), (:V2, :W, :ITEM2, '2026-06-01', 1, 'v2', 'b', 'b', now(), 'second');
insert into consents (workspace_id, contact_id, item_id, status, text_id)
select :W, id, :ITEM2, case when n % 7 = 1 then 'withdrawn' else 'granted' end, case when n % 2 = 0 then :V1::uuid else :V2::uuid end from n where n % 3 <> 0;
insert into consents (workspace_id, contact_id, item_id, status) select :W, id, :ITEM, 'granted' from n where n % 4 = 0;
\else
delete from consents where workspace_id = :W;
delete from messages where workspace_id = :W;
delete from conversations where workspace_id = :W;
delete from import_contacts where import_id = :IMP;
delete from contact_identities where workspace_id = :W;
delete from contact_sites where workspace_id = :W;
delete from contact_tag_links where workspace_id = :W;
delete from contact_field_values where workspace_id = :W;
update contacts set merged_into = null where workspace_id = :W and merged_into is not null;
delete from contacts where workspace_id = :W;
delete from workspaces where id = :W;
delete from accounts where id in (:OWNER, :LIMITED, :ASSIGNED, :NOCONV);
delete from auth.users where id in (:OWNER, :LIMITED, :ASSIGNED, :NOCONV);
delete from permissions where description = 'test-contacts-page';
\endif
commit;
