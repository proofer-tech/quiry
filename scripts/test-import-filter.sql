-- scripts/test-import-filter.sh 의 시드와 청소. 로컬 QA DB 전용. 워크스페이스 A(f1), B(f2).
\set A '''f1000000-0000-4000-8000-000000000001'''
\set B '''f2000000-0000-4000-8000-000000000002'''
\set OWNER '''f3000000-0000-4000-8000-000000000003'''
\set LIMITED '''f4000000-0000-4000-8000-000000000004'''
\set IMPA '''f5000000-0000-4000-8000-000000000005'''
\set IMPB '''f6000000-0000-4000-8000-000000000006'''
\set S1 '''f7000000-0000-4000-8000-000000000007'''
\set S2 '''f8000000-0000-4000-8000-000000000008'''
\set GRP '''f9000000-0000-4000-8000-000000000009'''
select :'step' = 'seed' as seed \gset
\if :seed
insert into auth.users (id, email) values (:OWNER, 'imp-filter-owner@quiry.test'), (:LIMITED, 'imp-filter-limited@quiry.test');
insert into accounts (id, email, name) values (:OWNER, 'imp-filter-owner@quiry.test', 'o'), (:LIMITED, 'imp-filter-limited@quiry.test', 'l')
  on conflict (id) do nothing;
insert into workspaces (id, slug, name, plan, owner_account_id) values (:A, 'imp-filter-a', 'A', 'partner', :OWNER), (:B, 'imp-filter-b', 'B', 'partner', :OWNER);
insert into widgets (id, workspace_id, key, name, page_slug, allowed_origins) values
  (:S1, :A, 'one', 'one', 'imp-filter-one', '{}'), (:S2, :A, 'two', 'two', 'imp-filter-two', '{}');
insert into imports (id, workspace_id, kind, file_name, account_id, via, status, counts) values
  (:IMPA, :A, 'contacts', 'a.csv', :OWNER, 'console', 'applied', '{}'), (:IMPB, :B, 'contacts', 'b.csv', :OWNER, 'console', 'applied', '{}');
-- 가져오지 않은 고객 1,200명(더 최근에 접속), 가져온 고객 10,002명. n 이 3의 배수면 새 고객(import_id 있음), 나머지는 채움과 그대로
insert into contacts (id, workspace_id, name, draft, import_id, last_seen_at)
select md5('imp-filter-other-' || n)::uuid, :A, 'other ' || n, false, null, now() from generate_series(1, 1200) n;
insert into contacts (id, workspace_id, name, draft, import_id, last_seen_at)
select md5('imp-filter-' || n)::uuid, :A, 'imp ' || lpad(n::text, 5, '0'), false, case when n % 3 = 0 then :IMPA::uuid end, now() - (n || ' minutes')::interval from generate_series(1, 10002) n;
insert into import_contacts (import_id, contact_id, outcome)
select :IMPA, md5('imp-filter-' || n)::uuid, (array['new', 'filled', 'same'])[n % 3 + 1] from generate_series(1, 10002) n;
insert into contact_identities (workspace_id, contact_id, kind, value)
select :A, md5('imp-filter-' || n)::uuid, 'email', 'imp' || n || '@example.com' from generate_series(1, 10002) n;
insert into contact_sites (workspace_id, contact_id, widget_id)
select :A, md5('imp-filter-' || n)::uuid, :S1 from generate_series(1, 10002) n;
insert into contact_sites (workspace_id, contact_id, widget_id)
select :A, md5('imp-filter-' || n)::uuid, :S2 from generate_series(9001, 10002) n;
-- 10001 은 합쳐진 고객, 10002 는 지운 고객
update contacts set merged_into = md5('imp-filter-1')::uuid where id = md5('imp-filter-10001')::uuid;
update contacts set deleted_at = now() where id = md5('imp-filter-10002')::uuid;
-- 사이트 two 의 contact.read 만 가진 구성원
insert into memberships (workspace_id, account_id, status) values (:A, :LIMITED, 'active');
insert into permission_groups (id, workspace_id, name, site_scope) values (:GRP, :A, 'two only', 'selected');
insert into permission_group_items (group_id, permission_key) values (:GRP, 'contact.read');
insert into permission_group_sites (group_id, widget_id, workspace_id) values (:GRP, :S2, :A);
insert into membership_groups (workspace_id, account_id, group_id) values (:A, :LIMITED, :GRP);
\else
delete from import_contacts where import_id in (:IMPA, :IMPB);
delete from contact_identities where workspace_id in (:A, :B);
delete from contact_sites where workspace_id in (:A, :B);
update contacts set merged_into = null where workspace_id in (:A, :B) and merged_into is not null;
delete from contacts where workspace_id in (:A, :B);
delete from workspaces where id in (:A, :B);
delete from accounts where id in (:OWNER, :LIMITED);
delete from auth.users where id in (:OWNER, :LIMITED);
\endif
