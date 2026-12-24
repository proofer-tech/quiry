-- 등록한 카드 청구(20261225020000)와 자동 충전 판정 시험. 실행: sh scripts/test-payapp-charge.sh
create role authenticated; create role anon; create role service_role;
create table plans (code text primary key, monthly_credits bigint, rank int);
insert into plans values ('free', 100000, 0), ('business', 1000000, 10);
create table workspaces (id uuid primary key default gen_random_uuid(), deleted_at timestamptz, plan text not null default 'free', plan_override jsonb);
create function plan_value(ws uuid, k text) returns bigint language sql as $$ select p.monthly_credits from workspaces w join plans p on p.code = w.plan where w.id = ws $$;
create table unlock_calls (ws uuid); create table evs (ws uuid, type text, payload jsonb);
create function credits_unlock(p_ws uuid, p_limit int default 1000) returns int language plpgsql as $$ begin insert into unlock_calls values (p_ws); return 0; end $$;
create function emit_event(ws uuid, t text, a text, b uuid, c jsonb, d jsonb) returns void language sql as $$ insert into evs values (ws, t, d) $$;
create table app_packs (code text primary key, app text not null, price_won int not null, monthly_credits bigint not null);
insert into app_packs values ('form', 'form', 14900, 400000), ('link', 'link', 9900, 250000);
create table workspace_app_packs (workspace_id uuid not null references workspaces(id) on delete cascade, pack text not null references app_packs(code), enabled_at timestamptz not null default now(), primary key (workspace_id, pack));
alter table workspaces add column auto_charge_pack text, add column auto_charge_pct int not null default 10, add column auto_charge_paused_at timestamptz, add column plan_grace_until timestamptz;
\i supabase/migrations/20261222030000_credit_ledger.sql
\i supabase/migrations/20261222080000_payments.sql
\i supabase/migrations/20261222090000_business_billing.sql
\i supabase/migrations/20261223020000_app_pack_credits.sql
\i supabase/migrations/20261224000000_payapp_billing_card.sql
\i supabase/migrations/20261225010000_payapp_cancel.sql
\i supabase/migrations/20261225020000_payapp_charge.sql
\i supabase/migrations/20261225040000_payapp_checkout.sql
\i supabase/migrations/20261225092000_charge_consent.sql
\i supabase/migrations/20261225101000_auto_charge_only.sql
create function pass(c boolean, m text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL %', m; end if; raise notice 'PASS %', m; end $$;
do $$
declare n text; acct uuid := gen_random_uuid(); w uuid; w2 uuid; b jsonb; b2 jsonb; id1 uuid; rows int;
begin
  insert into workspaces (plan) values ('business') returning id into w;
  insert into workspaces (plan) values ('business') returning id into w2;
  -- 카드 없음
  b := payment_charge_begin(w, 'pack2', false, acct, 'cv1');
  perform pass(b->>'error' = 'no_card' and (select count(*) from payments) = 0 and (select count(*) from evs) = 0, '수동 충전은 카드가 없으면 행도 이벤트도 남기지 않는다');
  b := payment_charge_begin(w, 'pack2', true, null);
  perform pass(b->>'error' = 'no_card' and (select status = 'failed' and charge_note = 'no_card' and amount = 24200 from payments where workspace_id = w), '자동 충전은 카드가 없으면 실패 행을 남긴다');
  perform pass((select count(*) from evs where type = 'payment.charge_failed' and ws = w and payload->>'error' = 'no_card') = 1, '카드 없음 사유 이벤트');
  perform pass(payment_charge_begin(w, 'nope', false, acct, 'cv1')->>'error' = 'unknown_pack', '모르는 묶음은 거절');
  insert into workspace_billing_cards (workspace_id, enc_bill, bill_no, buyer_phone) values (w, 'v1.a.b.c', '7', '01012345678'), (w2, 'v1.a.b.c', '8', '01012345678');
  -- 동의: 수동 충전은 동의 판이 없으면 행 없이 거절, 자동 충전은 동의 인자 없이 통과
  perform pass(payment_charge_begin(w, 'pack2', false, acct)->>'error' = 'consent_required' and payment_charge_begin(w, 'pack2', false, acct, '')->>'error' = 'consent_required' and payment_charge_begin(w, 'pack2', false, null, 'cv1')->>'error' = 'consent_required' and (select count(*) from payments where workspace_id = w and status = 'requested') = 0, '동의 없는 수동 충전은 consent_required 이고 결제 행이 없다');
  b := payment_charge_begin(w, 'pack2', false, acct, 'cv1'); id1 := (b->>'payment_id')::uuid;
  perform pass((select consent_version = 'cv1' and consent_at is not null and consent_account = acct and not auto from payments where id = id1), '동의한 수동 충전은 결제 행에 판, 시각, 계정을 남긴다');
  update payments set status = 'failed', charge_state = 'failed' where id = id1;
  b := payment_charge_begin(w, 'pack1', true, null); id1 := (b->>'payment_id')::uuid;
  perform pass((b->>'ok')::boolean and (select auto and consent_version is null and consent_account is null from payments where id = id1), '자동 충전은 동의 인자 없이 행을 만든다');
  update payments set status = 'failed', charge_state = 'failed' where id = id1;
  -- 청구액과 이중 청구 방지
  b := payment_charge_begin(w, 'pack2', false, acct, 'cv1');
  id1 := (b->>'payment_id')::uuid;
  perform pass((b->>'ok')::boolean and (b->>'amount')::int = 24200 and (b->>'credits')::bigint = 500000 and b->>'phone' = '01012345678', '청구액은 VAT 포함 24200');
  perform pass((select status = 'requested' and vat = 2200 and provider_ref is null and charge_state = 'pending' from payments where id = id1), '요청 전에 결제 행이 있다(VAT 2200)');
  perform pass(payment_charge_begin(w, 'pack2', false, acct, 'cv1')->>'error' = 'in_progress' and payment_charge_begin(w, 'pack1', true, null)->>'error' = 'in_progress', '결과가 정해지기 전에는 같은 워크스페이스를 다시 청구하지 않는다');
  begin insert into payments (workspace_id, kind, amount, status, charge_state) values (w, 'pack', 1, 'requested', 'pending'); perform pass(false, '유일 인덱스'); exception when unique_violation then perform pass(true, '진행 중 청구는 DB 인덱스도 한 건만 허용'); end;
  -- 결과를 모르는 건은 남아서 계속 막는다
  perform payment_charge_finish(id1, 'unknown', null, 'payapp_network');
  perform pass((select charge_state = 'unknown' and status = 'requested' from payments where id = id1) and payment_charge_begin(w, 'pack2', false, acct, 'cv1')->>'error' = 'in_progress', 'unknown 은 확인 대상으로 남아 다시 청구하지 않는다');
  perform pass((select count(*) from evs where type = 'payment.charge_unknown' and ws = w) = 1, 'unknown 이벤트');
  perform payment_charge_finish(id1, 'sent', 'M1', null);
  perform pass((select charge_state = 'sent' and provider_ref = 'M1' from payments where id = id1) and (select count(*) from evs where type = 'payment.charged' and ws = w and payload->>'mul_no' = 'M1') = 1, 'unknown 이 나중에 sent 로 정리되고 완료 이벤트');
  -- 통보가 먼저 온 경우: 행이 합쳐진다
  update payments set status = 'failed' where id = id1;
  b := payment_charge_begin(w, 'pack3', false, acct, 'cv1'); id1 := (b->>'payment_id')::uuid;
  perform pass((b->>'amount')::int = 86240, 'pack3 청구액 86240');
  perform payapp_process(payapp_receive(jsonb_build_object('pay_state','4','mul_no','M2','price','86240','var1', w || ':pack'), true));
  perform payment_charge_finish(id1, 'sent', 'M2', null);
  perform pass((select count(*) from payments where provider_ref = 'M2') = 1 and (select status from payments where provider_ref = 'M2') = 'paid' and not exists (select 1 from payments where id = id1), '통보가 먼저 와도 결제 행은 한 줄');
  -- 요청 뒤 통보
  b := payment_charge_begin(w, 'pack1', true, null); id1 := (b->>'payment_id')::uuid;
  perform pass((b->>'amount')::int = 5390, 'pack1 청구액 5390');
  perform payment_charge_finish(id1, 'sent', 'M3', null);
  n := payapp_process(payapp_receive(jsonb_build_object('pay_state','4','mul_no','M3','price','5390','var1', w || ':pack'), true));
  perform pass(n = 'processed' and (select status = 'paid' and auto from payments where provider_ref = 'M3'), '통보가 오면 그 행이 paid 로 바뀌고 지급된다');
  -- 거절
  b := payment_charge_begin(w2, 'pack2', true, null); id1 := (b->>'payment_id')::uuid;
  perform payment_charge_finish(id1, 'failed', null, '한도 초과');
  perform pass((select status = 'failed' and charge_note = '한도 초과' from payments where id = id1) and (select count(*) from evs where type = 'payment.charge_failed' and ws = w2 and payload->>'error' = '한도 초과') = 1, '거절은 failed 와 이벤트');
  perform payment_charge_finish(id1, 'sent', 'M9', null);
  perform pass((select provider_ref is null from payments where id = id1), '정리된 행은 다시 바뀌지 않는다');
  -- 자동 충전 판정
  update workspaces set auto_charge_pack = 'pack2' where id in (w, w2);
  insert into credit_buckets (workspace_id, kind, amount, remaining) values (w2, 'base', 1000000, 1000);
  perform pass((select count(*) from credit_auto_charge_due() where workspace_id = w2) = 0, '24시간 안에 실패한 자동 청구가 있으면 건너뛴다');
  update payments set created_at = now() - interval '25 hours' where workspace_id = w2;
  perform pass((select won from credit_auto_charge_due() where workspace_id = w2) = 24200, '24시간이 지나면 청구액으로 다시 대상');
  b := payment_charge_begin(w2, 'pack2', true, null); id1 := (b->>'payment_id')::uuid;
  perform payment_charge_finish(id1, 'unknown', null, 'payapp_network');
  update payments set created_at = now() - interval '5 hours' where id = id1;
  perform pass((select count(*) from credit_auto_charge_due() where workspace_id = w2) = 0, '결과를 모르는 청구가 있으면 시간이 지나도 대상이 아니다');
end $$;

-- 결제창 요청(20261225040000)
do $$
declare wf uuid; wp uuid; wb uuid; acc uuid := gen_random_uuid(); b jsonb; pid uuid;
begin
  insert into workspaces (plan) values ('free') returning id into wf;
  insert into workspaces (plan) values ('free') returning id into wp;
  insert into workspaces (plan) values ('business') returning id into wb;
  insert into workspace_app_packs (workspace_id, pack) values (wp, 'form');
  perform pass(payment_checkout_begin(wf, 'pack2', acc, 'v1')->>'error' = 'business_required' and not exists (select 1 from payments where workspace_id = wf), 'Free 이고 개별팩이 없으면 행 없이 business_required');
  perform pass(payment_checkout_begin(wb, 'pack2', acc, '')->>'error' = 'consent_required' and payment_checkout_begin(wb, 'nope', acc, 'v1')->>'error' = 'unknown_pack', '동의 판이 없거나 모르는 묶음은 거절');
  b := payment_checkout_begin(wp, 'pack3', acc, 'v1');
  perform pass((b->>'ok')::boolean and (b->>'amount')::int = 86240, '개별팩 Free 는 허용, 청구액은 DB 표에서');
  pid := (b->>'payment_id')::uuid;
  perform pass((select status = 'requested' and consent_version = 'v1' and consent_account = acc and consent_at is not null and provider_ref is null and amount = 86240 and vat = 7840 from payments where id = pid), '동의 판, 시각, 계정이 결제 행과 함께 남는다');
  perform pass((select count(*) from evs where type = 'payment.checkout_requested' and ws = wp) = 1, '같은 트랜잭션에서 이벤트');
  perform payment_checkout_finish(pid, '9001', null);
  perform pass((select provider_ref = '9001' and status = 'requested' from payments where id = pid) and (select count(*) from credit_buckets where payment_id = pid) = 0, 'mul_no 만 붙이고 지급하지 않는다');
  b := payment_checkout_begin(wb, 'pack1', acc, 'v1');
  perform payment_checkout_finish((b->>'payment_id')::uuid, null, 'payapp_x');
  perform pass((select status = 'failed' from payments where id = (b->>'payment_id')::uuid) and (select count(*) from evs where type = 'payment.checkout_failed') = 1, 'PayApp 거절은 실패로 닫고 이벤트');
end $$;

-- 대상 제한 p_only(20261225101000): 목록 밖은 급증이어도 멈춤 부작용이 없다
do $$
declare wa uuid; wb uuid; rows int;
begin
  insert into workspaces (plan, auto_charge_pack) values ('business', 'pack2') returning id into wa;
  insert into workspaces (plan, auto_charge_pack) values ('business', 'pack2') returning id into wb;
  insert into credit_buckets (workspace_id, kind, amount, remaining) values (wa, 'base', 1000000, 1000), (wb, 'base', 1000000, 1000);
  perform pass((select count(*) from credit_auto_charge_due() where workspace_id in (wa, wb)) = 2, 'p_only 를 안 주면 기존과 같이 둘 다 대상');
  perform pass((select count(*) from credit_auto_charge_due(now(), null) where workspace_id in (wa, wb)) = 2, 'p_only null 도 같다');
  insert into credit_ledger (workspace_id, delta, reason, created_at) values (wa, -900000, 'consume', now() - interval '1 hour'), (wb, -900000, 'consume', now() - interval '1 hour');
  select count(*) into rows from credit_auto_charge_due(now(), array[wa]) where workspace_id in (wa, wb);
  perform pass(rows = 0, '목록 안 급증 워크스페이스는 멈추고 반환에 없다');
  perform pass((select auto_charge_paused_at from workspaces where id = wa) is not null, '목록 안은 멈춤 설정');
  perform pass((select auto_charge_paused_at from workspaces where id = wb) is null, '목록 밖은 auto_charge_paused_at 이 그대로');
  perform pass((select count(*) from evs where type = 'workspace.auto_charge_paused' and ws = wb) = 0 and (select count(*) from evs where type = 'workspace.auto_charge_paused' and ws = wa) = 1, '목록 밖은 이벤트가 없다');
  select count(*) into rows from credit_auto_charge_due(now(), array[wb]);
  perform pass(rows = 0 and (select auto_charge_paused_at from workspaces where id = wb) is not null, '목록에 넣으면 그때 멈춘다');
end $$;
