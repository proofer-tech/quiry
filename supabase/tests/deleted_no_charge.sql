-- 삭제 예약한 워크스페이스는 갱신일이 지나도 Business+ 와 개별팩 다음 결제 대상에 안 뽑히고, 되돌리면 다시 뽑히는지 본다(티켓 10da3451).
-- 저장소 루트에서: psql -v ON_ERROR_STOP=1 -f supabase/tests/deleted_no_charge.sql <로컬 QA DB>. 마지막에 rollback 한다. 외부 호출은 없다.
begin;
\i supabase/migrations/20261225104000_app_pack_pay.sql
\i supabase/migrations/20261225110000_app_pack_renewal.sql
\i supabase/migrations/20261225111000_business_no_card_grace.sql
create or replace function pg_temp.eq(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FAIL % (got %, want %)', msg, a, b; end if; raise notice 'ok %', msg; end $$;
\set biz '00000000-0000-0000-0000-00000000d001'
\set pk '00000000-0000-0000-0000-00000000d002'
\set now '2027-03-10 12:00+09'
insert into workspaces (id, slug, name, plan) values (:'biz', 'dnc-biz', 'b', 'business'), (:'pk', 'dnc-pk', 'p', 'free');
insert into workspace_billing_cards (workspace_id, enc_bill, bill_no) values (:'biz', 'x', 'b'), (:'pk', 'x', 'b');
update workspaces set plan_renews_at = '2027-03-09 12:00+09' where id = :'biz';
insert into workspace_app_packs (workspace_id, pack) values (:'pk', 'link');
update workspaces set pack_renews_at = '2027-03-09 12:00+09' where id = :'pk';
select pg_temp.eq((select count(*) from business_charge_due(:'now') where workspace_id = :'biz'), 1::bigint, 'Business+ 갱신일이 지나면 대상');
select pg_temp.eq((select count(*) from app_pack_charge_due(:'now') where workspace_id = :'pk'), 1::bigint, '개별팩 갱신일이 지나면 대상');
update workspaces set deleted_at = '2027-03-01 12:00+09' where id in (:'biz', :'pk');
select pg_temp.eq((select count(*) from business_charge_due(:'now') where workspace_id = :'biz'), 0::bigint, '삭제된 Business+ 는 대상 아님');
select pg_temp.eq((select count(*) from app_pack_charge_due(:'now') where workspace_id = :'pk'), 0::bigint, '삭제된 개별팩은 대상 아님');
update workspaces set deleted_at = null where id in (:'biz', :'pk');
select pg_temp.eq((select count(*) from business_charge_due(:'now') where workspace_id = :'biz'), 1::bigint, '삭제 되돌린 Business+ 는 다시 대상');
select pg_temp.eq((select count(*) from app_pack_charge_due(:'now') where workspace_id = :'pk'), 1::bigint, '삭제 되돌린 개별팩은 다시 대상');
rollback;
