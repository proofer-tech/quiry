create or replace function t(c boolean, m text) returns void language plpgsql as $$ begin raise notice '% %', case when coalesce(c,false) then 'PASS' else 'FAIL' end, m; end $$;
create or replace function notice(j jsonb, verified boolean default true) returns text language plpgsql as $$ declare id bigint; begin id := payapp_receive(j, verified); return payapp_process(id); end $$;
create or replace function cardn(j jsonb) returns text language plpgsql as $$ declare id bigint; begin id := payapp_receive(j, true); return payapp_card_process(id); end $$;
create or replace function bal(w uuid) returns bigint language sql as $$ select credit_balance from workspaces where id = w $$;
create or replace function card(w uuid, bill text default 'B1') returns text language sql as $$ select cardn(jsonb_build_object('var1', w || ':card', 'billNo', bill, 'encBillCt', 'v1.x.y.z', 'card_name', '신한', 'cardno', '1234-56**-****-4321', 'buyerName', '홍', 'buyerPhone', '01012345678')) $$;
