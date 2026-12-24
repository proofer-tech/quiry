\i scripts/qa-payapp/helpers.sql
-- P: 등록 카드 충전
do $$
declare w uuid; b jsonb; r text; x bigint; pid uuid;
begin
  insert into workspaces (plan) values ('business') returning id into w;
  b := payment_charge_begin(w, 'pack2', false, gen_random_uuid(), 'cv1');
  perform t(b->>'error' = 'no_card', 'P1 카드 없으면 no_card');
  perform card(w, 'P');
  b := payment_charge_begin(w, 'pack2', false, gen_random_uuid(), 'cv1');
  perform t((b->>'amount')::int = 24200 and b->>'phone' = '01012345678', 'P2 수동 충전 청구액 24200, 등록 전화 사용');
  perform t(payment_charge_begin(w, 'pack3', false, gen_random_uuid(), 'cv1')->>'error' = 'in_progress', 'P3 결과 미정 청구가 있으면 두 번째 청구 거절');
  perform payment_charge_finish((b->>'payment_id')::uuid, 'sent', 'MP1');
  x := bal(w);
  r := notice(jsonb_build_object('pay_state','4','mul_no','MP1','price','24200','var1', w||':pack'));
  perform t(r = 'processed', 'P4 통보 4 processed: ' || r);
  perform t(bal(w) - x = 500000 and (select status from payments where provider_ref='MP1') = 'paid', 'P5 크레딧 500000 지급, 행 paid');
  perform t(notice(jsonb_build_object('pay_state','4','mul_no','MP1','price','24200','var1', w||':pack')) = 'duplicate', 'P6 같은 통보 재전송 duplicate');
  perform t(bal(w) - x = 500000, 'P7 재전송에도 한 번만 지급');
  -- 통보 먼저
  b := payment_charge_begin(w, 'pack1', false, gen_random_uuid(), 'cv1');
  r := notice(jsonb_build_object('pay_state','4','mul_no','MP2','price','5390','var1', w||':pack'));
  perform payment_charge_finish((b->>'payment_id')::uuid, 'sent', 'MP2');
  perform t(r = 'processed' and (select count(*) from payments where workspace_id=w and pack_code='pack1') = 1 and (select count(*) from payments where provider_ref='MP2') = 1, 'P8 통보 먼저 와도 결제 행 1개');
  -- 공급가 금액 통보는 실패
  b := payment_charge_begin(w, 'pack2', false, gen_random_uuid(), 'cv1'); perform payment_charge_finish((b->>'payment_id')::uuid, 'sent', 'MP3');
  r := notice(jsonb_build_object('pay_state','4','mul_no','MP3','price','22000','var1', w||':pack'));
  perform t(r = 'failed' and exists (select 1 from evs where ws=w and type='payment.grant_failed'), 'P9 공급가(22000) 통보는 failed + payment.grant_failed: ' || r);
  -- unknown 은 다음 청구를 막는다
  insert into workspaces (plan) values ('business') returning id into w; perform card(w, 'P2');
  b := payment_charge_begin(w, 'pack1', true, null); perform payment_charge_finish((b->>'payment_id')::uuid, 'unknown', null, 'payapp_network');
  perform t(payment_charge_begin(w, 'pack1', false, gen_random_uuid(), 'cv1')->>'error' = 'in_progress', 'P10 unknown 충전이 있으면 수동 충전도 거절');
  perform t((select count(*) from evs where ws=w and type in ('payment.charge_unknown')) = 1, 'P11 payment.charge_unknown 이벤트');
end $$;
-- A: 자동 충전 판정
do $$
declare w uuid; n int;
begin
  insert into workspaces (plan, auto_charge_pack, auto_charge_pct) values ('business', 'pack2', 10) returning id into w;
  insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at) values (w, 'pack', 1000, 50, now() + interval '1 year');
  perform t((select won from credit_auto_charge_due(now()) d where d.workspace_id = w) = 24200, 'A1 자동 충전 대상의 청구액 24200');
  perform payment_charge_begin(w, 'pack2', true, null);
  perform t(not exists (select 1 from credit_auto_charge_due(now()) d where d.workspace_id = w), 'A2 카드 없어 실패한 자동 청구 뒤 24시간 대상 아님');
  perform t((select count(*) from evs where ws=w and type='payment.charge_failed') = 1, 'A3 카드 없음 실패 이벤트');
end $$;
-- X: 취소
do $$
declare w uuid; b jsonb; r text; x bigint; pid uuid;
begin
  insert into workspaces (plan) values ('business') returning id into w; perform card(w, 'X');
  b := payment_charge_begin(w, 'pack2', false, gen_random_uuid(), 'cv1'); perform payment_charge_finish((b->>'payment_id')::uuid, 'sent', 'MX1');
  perform notice(jsonb_build_object('pay_state','4','mul_no','MX1','price','24200','var1', w||':pack'));
  x := bal(w);
  r := notice(jsonb_build_object('pay_state','70','mul_no','MX1c','orig_mul_no','MX1','price','12100','orig_price','24200'));
  perform t(r = 'processed' and x - bal(w) = 250000, 'X1 부분취소 70(절반)은 250000 회수: ' || r || ' ' || (x - bal(w)));
  perform t(notice(jsonb_build_object('pay_state','70','mul_no','MX1c','orig_mul_no','MX1','price','12100','orig_price','24200')) = 'duplicate' and x - bal(w) = 250000, 'X2 같은 부분취소 재통보 duplicate');
  -- 사용으로 남은 양을 줄인 뒤 전액 취소
  update credit_buckets set remaining = 1000 where payment_id = (select id from payments where provider_ref='MX1');
  update workspaces set credit_balance = credit_balance - 249000 where id = w;
  x := bal(w);
  r := notice(jsonb_build_object('pay_state','9','mul_no','MX1'));
  perform t(r = 'processed' and x - bal(w) = 1000 and (select remaining from credit_buckets where payment_id = (select id from payments where provider_ref='MX1')) = 0, 'X3 전액취소 9 는 남은 양만 회수(음수 없음)');
  perform t((select status from payments where provider_ref='MX1') = 'cancelled', 'X4 결제 행 cancelled');
  perform t(notice(jsonb_build_object('pay_state','9','mul_no','MX1')) = 'duplicate', 'X5 같은 9 재통보 duplicate');
  perform t((select count(*) from evs where ws=w and type='payment.cancelled') = 2, 'X6 payment.cancelled 이벤트(70, 9 각 1건)');
  -- payapp_refund 뒤 취소 통보
  b := payment_charge_begin(w, 'pack1', false, gen_random_uuid(), 'cv1'); perform payment_charge_finish((b->>'payment_id')::uuid, 'sent', 'MX2');
  perform notice(jsonb_build_object('pay_state','4','mul_no','MX2','price','5390','var1', w||':pack'));
  pid := (select id from payments where provider_ref='MX2');
  x := bal(w);
  perform payapp_refund(pid);
  perform t(x - bal(w) = 100000, 'X7 payapp_refund 가 100000 회수');
  r := notice(jsonb_build_object('pay_state','9','mul_no','MX2'));
  perform t(x - bal(w) = 100000, 'X8 그 뒤 취소 통보 9 가 와도 추가 회수 없음: ' || r);
  -- Business 전액 취소
  perform business_charge_result(((business_charge_begin(w, 'c1', 42900))->>'id')::uuid, 'paid', 'MX3');
  r := notice(jsonb_build_object('pay_state','64','mul_no','MX3'));
  perform t(r = 'processed' and (select plan from workspaces where id=w) = 'free' and exists (select 1 from evs where ws=w and type='workspace.plan_downgraded'), 'X9 Business 결제 64 취소는 Free 로 강등 + 이벤트');
  -- Business 부분취소는 강등하지 않는다
  insert into workspaces (plan) values ('free') returning id into w; perform card(w, 'X2');
  perform business_charge_result(((business_charge_begin(w, 'init:x', 42900))->>'id')::uuid, 'paid', 'MX4');
  r := notice(jsonb_build_object('pay_state','71','mul_no','MX4c','orig_mul_no','MX4','price','10000','orig_price','42900'));
  perform t(r = 'processed' and (select plan from workspaces where id=w) = 'business' and (select plan_grace_until from workspaces where id=w) is null, 'X10 Business 부분취소 71 은 강등도 유예도 없음');
  perform t(notice(jsonb_build_object('pay_state','9','mul_no','NOPE')) = 'failed', 'X11 원 결제가 없는 취소는 failed');
end $$;
-- K: 해지, 해지 취소, 카드 삭제
do $$
declare w uuid; r text; v timestamptz; cyc text;
begin
  insert into workspaces (plan) values ('free') returning id into w; perform card(w, 'K');
  perform business_charge_result(((business_charge_begin(w, 'init:k', 42900))->>'id')::uuid, 'paid', 'MK1');
  select plan_renews_at into v from workspaces where id = w;
  perform t(business_cancel_schedule(w, gen_random_uuid()) = 'scheduled', 'K1 해지 예약');
  perform t((select plan_cancel_at from workspaces where id=w) = v, 'K2 해지일 = 다음 결제일');
  perform t(not exists (select 1 from business_charge_due(v + interval '1 hour') d where d.workspace_id = w), 'K3 해지 예약자는 결제일에 결제 대상 아님');
  perform t(business_charge_begin(w, 'zz', 42900) is null, 'K4 해지 예약자는 청구 시작도 거절');
  perform t(business_cancel_schedule(w, null) = 'already', 'K5 두 번 예약은 already');
  perform t(business_cancel_undo(w, null) = 'undone' and exists (select 1 from business_charge_due(v + interval '1 hour') d where d.workspace_id = w), 'K6 해지 취소 뒤 다시 결제 대상');
  perform business_cancel_schedule(w, null);
  perform t(business_cancel_expire(v - interval '1 minute') = 0, 'K7a 해지일 전에는 그대로');
  perform business_cancel_expire(v + interval '1 minute');
  perform t((select plan from workspaces where id=w) = 'free', 'K7b 해지일이 지나면 Free');
  perform t((select count(*) from evs where ws=w and type in ('workspace.cancel_scheduled','workspace.cancel_undone')) = 3, 'K8 해지 예약과 취소 이벤트');
  r := billing_card_delete(w, null);
  perform t(r = 'deleted' and not exists (select 1 from workspace_billing_cards where workspace_id=w) and exists (select 1 from evs where ws=w and type='billing.card_deleted'), 'K9 카드 삭제 + 이벤트');
  perform t(billing_card_delete(w, null) = 'none', 'K10 없는 카드 삭제는 none');
end $$;
-- S: 해지 예약 뒤 다른 경로로 Free 가 되면
do $$
declare w uuid; r text;
begin
  insert into workspaces (plan) values ('free') returning id into w; perform card(w, 'S');
  perform business_charge_result(((business_charge_begin(w, 'init:s', 42900))->>'id')::uuid, 'paid', 'MS1');
  perform business_cancel_schedule(w, null);
  r := notice(jsonb_build_object('pay_state','9','mul_no','MS1'));
  perform t((select plan from workspaces where id=w) = 'free', 'S1 해지 예약 뒤 결제 전액 취소로 Free');
  perform t((select plan_cancel_at from workspaces where id=w) is null, 'S2 Free 로 내려가면 해지 예약이 지워진다');
  perform t(business_charge_begin(w, 'init:s2', 42900) is not null, 'S3 그 뒤 Business 를 다시 결제할 수 있다');
end $$;
do $$
declare w uuid; g timestamptz;
begin
  insert into workspaces (plan) values ('free') returning id into w; perform card(w, 'S2');
  perform business_charge_result(((business_charge_begin(w, 'init:s3', 42900))->>'id')::uuid, 'paid', 'MS2');
  update workspaces set plan_renews_at = now() + interval '10 days' where id = w;
  perform business_payment_failed(w);  -- 유예 중
  perform business_cancel_schedule(w, null);
  select plan_grace_until into g from workspaces where id = w;
  perform credit_billing_expire(g + interval '1 minute');
  perform t((select plan from workspaces where id=w) = 'free' and (select plan_cancel_at from workspaces where id=w) is null, 'S4 유예 만료로 Free 가 되면 해지 예약이 지워진다');
end $$;
do $$
declare w uuid; r text;
begin
  insert into workspaces (plan) values ('free') returning id into w; perform card(w, 'S5');
  perform business_charge_result(((business_charge_begin(w, 'init:s5', 42900))->>'id')::uuid, 'paid', 'MS5');
  perform business_cancel_schedule(w, null);
  perform notice(jsonb_build_object('pay_state','9','mul_no','MS5'));
  r := notice(jsonb_build_object('pay_state','4','mul_no','MS6','price','42900','var1', w||':business'));
  raise notice 'INFO S5 결제창 통보로 다시 Business: % plan=% cancel_at=%', r, (select plan from workspaces where id=w), (select plan_cancel_at from workspaces where id=w);
  perform t(exists (select 1 from business_charge_due((select plan_renews_at from workspaces where id=w) + interval '1 hour') d where d.workspace_id = w), 'S5a 다시 결제한 Business 는 다음 결제일에 결제 대상이다');
  perform business_cancel_expire((select plan_renews_at from workspaces where id=w) + interval '1 minute');
  perform t((select plan from workspaces where id=w) = 'business', 'S5b 다시 결제한 Business 가 남은 해지 예약 때문에 다음 결제일에 Free 로 내려가지 않는다');
end $$;
