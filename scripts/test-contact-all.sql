-- scripts/test-contact-all.sh 의 시드와 청소. 로컬 QA DB 전용. 워크스페이스 a1, 고객 1,100명.
-- 고객 id 는 끝자리가 순번이라 id 순서로 1,001번째부터가 n > 1000 이다.
\set W '''a1000000-0000-4000-8000-0000000000a1'''
\set OWNER '''a2000000-0000-4000-8000-0000000000a2'''
\set S1 '''a3000000-0000-4000-8000-0000000000a3'''
\set S2 '''a4000000-0000-4000-8000-0000000000a4'''
\set TEARLY '''a5000000-0000-4000-8000-0000000000a5'''
\set TLATE '''a6000000-0000-4000-8000-0000000000a6'''
\set FIELD '''a7000000-0000-4000-8000-0000000000a7'''
\set ITEM '''a8000000-0000-4000-8000-0000000000a8'''
select :'step' = 'seed' as seed, :'step' = 'off' as off \gset
begin;
set local quiry.consent_cmd = '1';
\if :seed
create temp table n on commit drop as select g as n, ('c1000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid as id from generate_series(1, 1100) g;
insert into auth.users (id, email) values (:OWNER, 'contact-all-owner@quiry.test');
insert into accounts (id, email, name) values (:OWNER, 'contact-all-owner@quiry.test', 'o') on conflict (id) do nothing;
insert into workspaces (id, slug, name, plan, owner_account_id, settings) values (:W, 'contact-all', 'all', 'partner', :OWNER, '{"services":{"send":true}}');
insert into widgets (id, workspace_id, key, name, page_slug, allowed_origins) values
  (:S1, :W, 'one', 'one', 'contact-all-one', '{}'), (:S2, :W, 'two', 'two', 'contact-all-two', '{}');
insert into contacts (id, workspace_id, name, draft) select id, :W, 'all ' || lpad(n::text, 5, '0'), false from n;
insert into contact_identities (workspace_id, contact_id, kind, value, bounced_at)
select :W, id, 'email', 'all' || n || '@example.com', case when n > 1090 then now() end from n;
insert into contact_sites (workspace_id, contact_id, widget_id) select :W, id, :S1 from n;
insert into contact_sites (workspace_id, contact_id, widget_id) select :W, id, :S2 from n where n > 1000;
insert into conversations (workspace_id, contact_id, widget_id, status) select :W, id, :S1, 'open' from n;
insert into contact_tags (id, workspace_id, name, color) values (:TEARLY, :W, 'early', 'sky'), (:TLATE, :W, 'late', 'red');
insert into contact_tag_links (workspace_id, contact_id, tag_id) select :W, id, case when n > 1000 then :TLATE::uuid else :TEARLY::uuid end from n;
insert into contact_field_defs (id, workspace_id, name, kind, options) values (:FIELD, :W, 'grade', 'select', '{A,B}');
insert into contact_field_values (workspace_id, contact_id, field_id, value) select :W, id, :FIELD, case when n > 1000 then 'B' else 'A' end from n;
-- 위젯을 만드는 트리거가 가드 설정을 비우므로 여기서 다시 켠다
set local quiry.consent_cmd = '1';
insert into consent_items (id, workspace_id, widget_id, name) values (:ITEM, :W, :S1, 'item');
insert into consents (workspace_id, contact_id, item_id, status) select :W, id, :ITEM, 'granted' from n;
update contacts set send_mail_off_at = now() where id in (select id from n where n between 1001 and 1005);
\elif :off
-- 수신 거부한 고객도 1,000명을 넘긴다. 받을 수 있는 사람은 1081..1090 만 남는다
update contacts set send_mail_off_at = now() where workspace_id = :W and right(id::text, 12)::int <= 1080;
\else
delete from consents where workspace_id = :W;
delete from consent_items where workspace_id = :W;
delete from conversations where workspace_id = :W;
delete from contact_identities where workspace_id = :W;
delete from contact_sites where workspace_id = :W;
delete from contact_tag_links where workspace_id = :W;
delete from contact_field_values where workspace_id = :W;
delete from contacts where workspace_id = :W;
delete from workspaces where id = :W;
delete from accounts where id = :OWNER;
delete from auth.users where id = :OWNER;
\endif
commit;
