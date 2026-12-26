-- PayApp 통보 처리 시험(20261222080000, 20261225010000). 실행: sh scripts/test-payapp.sh
create role authenticated; create role anon; create role service_role;
create table plans (code text primary key, monthly_credits bigint, rank int);
insert into plans values ('free', 100000, 0), ('business', 1000000, 10);
create table workspaces (id uuid primary key default gen_random_uuid(), deleted_at timestamptz, plan text not null default 'free', plan_override jsonb);
create function plan_value(ws uuid, k text) returns bigint language sql as $$ select p.monthly_credits from workspaces w join plans p on p.code = w.plan where w.id = ws $$;
create table evs (ws uuid, type text, payload jsonb);
create function emit_event(ws uuid, t text, a text, b uuid, c jsonb, d jsonb) returns void language sql as $$ insert into evs values (ws, t, d) $$;
create table unlock_calls (ws uuid, at timestamptz default clock_timestamp());
create function credits_unlock(p_ws uuid, p_limit int default 1000) returns int language plpgsql as $$ begin insert into unlock_calls (ws) values (p_ws); return 0; end $$;
\i supabase/migrations/20261222030000_credit_ledger.sql
\i supabase/migrations/20261222080000_payments.sql
\i supabase/migrations/20261222090000_business_billing.sql
update plans set price_won = 42900 where code = 'business'; -- 20261225060000 과 같은 값(그 파일은 app_packs 표도 갱신해 여기서는 못 쓴다)
\i supabase/migrations/20261224000000_payapp_billing_card.sql
\i supabase/migrations/20261225010000_payapp_cancel.sql
\i supabase/migrations/20261225091000_payapp_notice_pii.sql
\i supabase/migrations/20261225093000_payapp_card_deletions.sql
\i supabase/migrations/20261226090000_workspace_delete_card.sql
create function pass(c boolean, m text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL %', m; end if; raise notice 'PASS %', m; end $$;
do $$
declare w uuid; n bigint; r text; raw jsonb; p2 uuid; bal bigint;
begin
  insert into workspaces default values returning id into w;
  raw := jsonb_build_object('pay_state', '4', 'mul_no', '1001', 'price', '24200', 'var1', w || ':pack');
  perform pass((select won from credit_packs where code = 'pack2') = 22000 and (select charge_won from credit_packs where code = 'pack2') = 24200, '묶음은 공급가와 청구액을 따로 가진다');
  n := payapp_receive(raw, false);
  perform pass((select count(*) from payapp_notices) = 1, '원문이 먼저 저장된다');
  r := payapp_process(n); perform pass(r = 'failed' and (select count(*) from payments) = 0, '검증 안 된 통보는 지급하지 않는다');
  n := payapp_receive(raw, true);
  r := payapp_process(n);
  perform pass(r = 'processed', '정상 통보는 처리된다');
  perform pass((select remaining from credit_buckets where workspace_id = w and kind = 'pack') = 500000, 'pack 묶음 50만 지급');
  perform pass((select credit_balance from workspaces where id = w) = 500000, '잔액 캐시 갱신');
  perform pass((select count(*) from unlock_calls where ws = w) = 1, 'credits_unlock 호출');
  perform pass((select amount = 24200 and vat = 2200 from payments where provider_ref = '1001'), '청구액 24200, VAT 2200');
  n := payapp_receive(raw, true);
  r := payapp_process(n); perform pass(r = 'duplicate' and (select count(*) from credit_buckets where workspace_id = w) = 1, '같은 mul_no 는 한 번만 지급');
  n := payapp_receive(raw || '{"mul_no":"1002","price":"22000"}', true);
  r := payapp_process(n);
  perform pass(r = 'failed' and (select count(*) from payments) = 1 and (select error from payapp_notices where id = n) like 'unknown_pack_price%', '공급가 금액은 청구액과 달라 실패');
  perform pass((select count(*) from evs where ws = w and type = 'payment.grant_failed' and payload->>'mul_no' = '1002') = 1, '지급 실패는 payment.grant_failed 이벤트를 남긴다');
  insert into payments (workspace_id, kind, amount, vat, status, provider_ref, auto) values (w, 'pack', 5390, 490, 'requested', '1005', true);
  n := payapp_receive(raw || '{"mul_no":"1005","price":"24200"}', true);
  r := payapp_process(n); perform pass(r = 'failed' and (select status from payments where provider_ref = '1005') = 'requested', '요청 금액과 통보 금액이 다르면 실패');
  update workspaces set plan = 'business' where id = w;
  n := payapp_receive(jsonb_build_object('pay_state','16','mul_no','1006','var1', w || ':business'), true);
  r := payapp_process(n); perform pass(r = 'ignored' and (select plan from workspaces where id = w) = 'business' and not exists (select 1 from workspaces where id = w and plan_grace_until is not null), '16 은 실패로 보지 않는다');
  n := payapp_receive(jsonb_build_object('pay_state','71','mul_no','1007','var1', w || ':business'), true);
  r := payapp_process(n); perform pass(r = 'failed' and not exists (select 1 from workspaces where id = w and plan_grace_until is not null), '71 은 정기결제 실패 분기를 타지 않는다(결제를 못 찾아 취소 처리 실패)');
  update workspaces set plan = 'free' where id = w;
  n := payapp_receive(jsonb_build_object('pay_state','8','mul_no','1003','var1', w || ':pack'), true);
  r := payapp_process(n); perform pass(r = 'ignored', '그 밖의 상태는 무시');
  n := payapp_receive(jsonb_build_object('pay_state','70','mul_no','c1','orig_mul_no','1001','price','6050','orig_price','24200'), true);
  r := payapp_process(n); perform pass(r = 'processed' and (select credit_balance from workspaces where id = w) = 375000, '70 부분취소는 취소 몫(1/4)만 거둔다');
  perform pass((select status from payments where provider_ref = '1001') = 'paid', '부분취소 뒤에도 결제는 paid');
  n := payapp_receive(jsonb_build_object('pay_state','70','mul_no','c1','orig_mul_no','1001','price','6050','orig_price','24200'), true);
  r := payapp_process(n); perform pass(r = 'duplicate' and (select credit_balance from workspaces where id = w) = 375000, '같은 부분취소가 두 번 와도 한 번만');
  n := payapp_receive(jsonb_build_object('pay_state','71','mul_no','c2','orig_mul_no','1001','price','2420','orig_price','24200'), true);
  r := payapp_process(n); perform pass(r = 'processed' and (select credit_balance from workspaces where id = w) = 325000, '71 부분취소도 몫만 거둔다');
  perform pass((select count(*) from evs where ws = w and type = 'payment.cancelled') = 2, '취소 이벤트를 남긴다');
  update credit_buckets set remaining = 100000 where workspace_id = w and kind = 'pack';
  update workspaces set credit_balance = 100000 where id = w;
  n := payapp_receive(jsonb_build_object('pay_state','9','mul_no','1001'), true);
  r := payapp_process(n); perform pass(r = 'processed' and (select credit_balance from workspaces where id = w) = 0 and (select status from payments where provider_ref = '1001') = 'cancelled', '9 전액 취소는 남은 몫을 거두고 cancelled');
  n := payapp_receive(jsonb_build_object('pay_state','9','mul_no','1001'), true);
  r := payapp_process(n); perform pass(r = 'duplicate' and (select credit_balance from workspaces where id = w) = 0, '전액 취소 중복은 한 번만');
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','2001','price','5390','var1', w || ':pack'), true);
  perform payapp_process(n);
  select id into p2 from payments where provider_ref = '2001';
  bal := (select credit_balance from workspaces where id = w);
  r := payapp_refund(p2)::text;
  perform pass(r = '5390' and (select credit_balance from workspaces where id = w) = bal - 100000, 'payapp_refund 가 먼저 거둔다');
  n := payapp_receive(jsonb_build_object('pay_state','64','mul_no','2001'), true);
  r := payapp_process(n); perform pass(r = 'processed' and (select credit_balance from workspaces where id = w) = bal - 100000, '64 는 refund 로 이미 거둔 몫을 또 거두지 않는다');
  perform pass((select min(remaining) from credit_buckets where workspace_id = w) >= 0, '묶음 잔량이 음수가 되지 않는다');
  n := payapp_receive(jsonb_build_object('pay_state','4','mul_no','b1','price','42900','var1', w || ':business'), true);
  r := payapp_process(n); perform pass(r = 'processed' and (select plan from workspaces where id = w) = 'business', 'business 결제');
  n := payapp_receive(jsonb_build_object('pay_state','9','mul_no','b1'), true);
  r := payapp_process(n); perform pass(r = 'processed' and (select plan from workspaces where id = w) = 'free' and (select count(*) from evs where type = 'workspace.plan_downgraded') = 1, 'business 전액 취소는 Free 로 내린다');
  n := payapp_receive(jsonb_build_object('pay_state','9','mul_no','nope'), true);
  r := payapp_process(n); perform pass(r = 'failed', '모르는 결제의 취소는 실패');
  perform payapp_process(payapp_receive(jsonb_build_object('pay_state','4','mul_no','3001','price','24200','var1', w || ':pack'), true));
  update credit_buckets set remaining = 400000 where payment_id = (select id from payments where provider_ref = '3001');
  perform pass(payapp_refund((select id from payments where provider_ref = '3001')) = 19360, '안 쓴 몫(80%)만 환불 금액 19360원');
  update payments set paid_at = now() - interval '8 days' where provider_ref = '3001';
  perform pass(payapp_refund((select id from payments where provider_ref = '3001')) = 0, '7일 지나면 0');
  -- 카드 등록 통보(20261224000000): 원문에서 비밀값을 뺀다
  n := payapp_receive(jsonb_build_object('encBill','PLAIN','linkkey','K','linkval','V','hash','H','billNo','7','buyerName','kim','buyerPhone','010','card_name','국민','cardno','1234-56**-****-9876','var1', w || ':card','encBillCt','v1.a.b.c'), false);
  perform pass(payapp_card_process(n) = 'failed' and (select count(*) from workspace_billing_cards) = 0, '검증 안 된 카드 통보는 저장하지 않는다');
  perform pass((select payapp_notices.raw::text from payapp_notices where id = n) !~ 'buyerName|buyerPhone|kim', 'failed 원문에도 구매자 정보가 없다');
  perform pass(not ((select payapp_notices.raw::text from payapp_notices where id = n) ~ 'PLAIN|"K"|"V"|"H"|encBillCt'), 'raw 에 encBill, linkkey, linkval, hash, 암호문이 남지 않는다');
  n := payapp_receive(jsonb_build_object('encBill','PLAIN','billNo','7','buyerName','kim','buyerPhone','010','card_name','국민','cardno','1234-56**-****-9876','var1', w || ':card','encBillCt','v1.a.b.c'), true);
  perform pass((select payapp_notices.raw::text from payapp_notices where id = n) !~ 'PLAIN', '저장 시점에 평문 encBill 을 뺀다');
  perform pass(payapp_card_process(n) = 'processed', '검증된 카드 통보는 처리된다');
  perform pass((select enc_bill from workspace_billing_cards where workspace_id = w) = 'v1.a.b.c' and (select card_mask from workspace_billing_cards) = '****9876', '암호문과 가린 카드 번호 저장');
  perform pass((select count(*) from evs where type = 'billing.card_registered' and ws = w) = 1 and (select payload::text from evs where type = 'billing.card_registered') !~ 'v1\.a|PLAIN', '이벤트 한 건, 암호문 없음');
  perform pass((select payapp_notices.raw::text from payapp_notices where id = n) !~ 'encBillCt', '처리 뒤 원문에서 암호문도 지운다');
  perform pass((select payapp_notices.raw::text from payapp_notices where id = n) !~ 'buyerName|buyerPhone|kim' and (select buyer_name from workspace_billing_cards) = 'kim' and (select buyer_phone from workspace_billing_cards) = '010', 'processed 원문에 구매자 이름과 전화번호가 없고 카드 표의 값은 그대로다');
  n := payapp_receive(jsonb_build_object('billNo','7','buyerName','lee','buyerPhone','011','var1', w || ':card','encBillCt','v1.x.y.z'), true);
  perform pass(payapp_card_process(n) = 'duplicate', 'duplicate 로 처리된다');
  perform pass((select payapp_notices.raw::text from payapp_notices where id = n) !~ 'buyerName|buyerPhone|lee', 'duplicate 원문에도 구매자 정보가 없다');
  perform pass((select enc_bill from workspace_billing_cards) = 'v1.a.b.c' and (select count(*) from evs where type = 'billing.card_registered') = 1, '같은 billNo 통보는 한 번만');
  perform pass(payapp_card_process(n) = 'duplicate', '처리한 통보를 다시 처리해도 같은 결과');
  n := payapp_receive(jsonb_build_object('billNo','8','card_name','신한','cardno','1111222233334444','var1', w || ':card','encBillCt','v1.n.e.w'), true);
  
  r := payapp_card_process(n);
  perform pass(r = 'processed' and (select count(*) from workspace_billing_cards) = 1 and (select enc_bill from workspace_billing_cards) = 'v1.n.e.w' and (select card_mask from workspace_billing_cards) = '****4444', '다시 등록하면 카드를 바꾼다');
  -- 카드 교체(20261225093000): 이전 카드(7)가 삭제 대기로 옮겨지고 새 카드(8)는 그대로다
  perform pass((select count(*) from payapp_card_deletions where workspace_id = w and bill_no = '7' and state = 'pending' and enc_bill = 'v1.a.b.c') = 1 and (select bill_no from workspace_billing_cards where workspace_id = w) = '8', '카드를 바꾸면 이전 카드가 삭제 대기가 되고 새 카드가 저장된다');
  n := payapp_receive(jsonb_build_object('billNo','8','var1', w || ':card','encBillCt','v1.n.e.w'), true);
  perform pass(payapp_card_process(n) = 'duplicate' and (select count(*) from payapp_card_deletions where workspace_id = w) = 1 and (select bill_no from workspace_billing_cards where workspace_id = w) = '8', '같은 등록 통보를 다시 처리해도 대기는 늘지 않고 새 카드는 남는다');
  perform pass((select count(*) from card_deletion_claim(w, 10)) = 1 and (select count(*) from card_deletion_claim(w, 10)) = 0, '삭제 대기는 한 번만 잡힌다(두 번째 잡기는 비어 있다)');
  perform card_deletion_result((select id from payapp_card_deletions where workspace_id = w and bill_no = '7'), false, 'payapp_network');
  perform pass((select state = 'pending' and last_error = 'payapp_network' and enc_bill is not null from payapp_card_deletions where bill_no = '7') and (select count(*) from workspace_billing_cards where workspace_id = w and bill_no = '8') = 1, '삭제가 실패하면 대기가 남고 새 카드는 유지된다');
  perform pass((select count(*) from evs where ws = w and type = 'billing.card_delete_failed') = 1 and (select string_agg(payload::text, '') from evs where type like 'billing.card_%') !~ 'v1\.|PLAIN', '실패는 이벤트로 남고 이벤트에 카드 키가 없다');
  perform pass((select count(*) from card_deletion_claim(w, 10)) = 1, '실패한 대기는 다시 잡힌다');
  perform card_deletion_result((select id from payapp_card_deletions where bill_no = '7'), true);
  perform pass((select state = 'done' and enc_bill is null from payapp_card_deletions where bill_no = '7') and (select count(*) from card_deletion_claim(w, 10)) = 0, '재시도가 성공하면 대기가 닫히고 키가 지워진다');
  perform pass((select count(*) from evs where type = 'billing.card_deleted_old') = 1 and (select count(*) from payapp_notices where payapp_notices.raw::text ~ 'v1\.[a-z]\.|encBillCt') = 0, '이전 카드 삭제 이벤트 한 건, 통보 원문에 카드 키가 없다');
  insert into payapp_card_deletions (workspace_id, bill_no, enc_bill) values (w, '8', 'v1.n.e.w');
  perform pass((select count(*) from card_deletion_claim(w, 10)) = 0, '현재 카드와 같은 대기는 잡히지 않는다');
  perform pass((select state from payapp_card_deletions where bill_no = '8') = 'skipped', '지금 등록된 카드와 같은 대기는 지우지 않고 skipped 로 닫는다');
  n := payapp_receive(jsonb_build_object('billNo','9','var1', gen_random_uuid() || ':card','encBillCt','v1.n.e.w'), true);
  perform pass(payapp_card_process(n) = 'failed' and (select count(*) from workspace_billing_cards) = 1, '없는 워크스페이스는 failed');
end $$;
-- 워크스페이스 삭제 예약, 바로 지우기: 카드 키가 삭제 대기로 먼저 옮겨진다(20261226090000)
do $$
declare w uuid; w2 uuid; n bigint;
begin
  insert into workspaces default values returning id into w;
  n := payapp_receive(jsonb_build_object('billNo','D1','var1', w || ':card','encBillCt','v1.d.1.k'), true);
  perform pass(payapp_card_process(n) = 'processed', '삭제 시험용 카드 등록');
  update workspaces set deleted_at = now() where id = w;
  perform pass((select count(*) from workspace_billing_cards where workspace_id = w) = 0 and (select enc_bill from payapp_card_deletions where workspace_id = w and bill_no = 'D1' and state = 'pending') = 'v1.d.1.k', '삭제 예약: 카드 키가 삭제 대기로 옮겨지고 카드 행은 사라진다');
  update workspaces set deleted_at = null where id = w;
  perform pass((select count(*) from workspace_billing_cards where workspace_id = w) = 0 and (select count(*) from payapp_card_deletions where workspace_id = w) = 1, '예약을 되돌려도 카드는 없는 상태이고 대기는 그대로 한 건이다');
  perform pass((select count(*) from card_deletion_claim(w, 10)) = 1, '삭제 대기를 잡는다');
  perform card_deletion_result((select id from payapp_card_deletions where workspace_id = w), false, 'boom');
  perform pass((select state from payapp_card_deletions where workspace_id = w) = 'pending' and (select count(*) from card_deletion_claim(w, 10)) = 1, 'billDelete 실패 뒤에도 대기가 남아 다시 잡힌다');
  perform card_deletion_result((select id from payapp_card_deletions where workspace_id = w), true);
  perform pass((select state = 'done' and enc_bill is null from payapp_card_deletions where workspace_id = w), '재시도 성공이면 대기가 닫힌다');
  insert into workspaces default values returning id into w2;
  n := payapp_receive(jsonb_build_object('billNo','D2','var1', w2 || ':card','encBillCt','v1.d.2.k'), true);
  perform payapp_card_process(n);
  delete from workspaces where id = w2;
  perform pass((select count(*) from workspace_billing_cards where workspace_id = w2) = 0 and (select enc_bill from payapp_card_deletions where workspace_id = w2) = 'v1.d.2.k', '바로 지우기: 워크스페이스 행이 지워져도 billDelete 대상 키가 남는다');
  perform pass((select count(*) from card_deletion_claim(w2, 10)) = 1, '행이 없는 워크스페이스의 대기도 잡힌다');
  perform card_deletion_result((select id from payapp_card_deletions where workspace_id = w2), true);
  perform pass((select state from payapp_card_deletions where workspace_id = w2) = 'done', '행이 없어도 결과 기록이 된다(이벤트 없이)');
end $$;
