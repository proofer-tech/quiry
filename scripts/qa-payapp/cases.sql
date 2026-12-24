\i scripts/qa-payapp/helpers.sql
do $$
declare w uuid; w2 uuid; b jsonb; r text; n int; x bigint; rid bigint; v timestamptz; pid uuid;
begin
  -- M: 최종 정의 점검
  perform t((select prosrc from pg_proc where proname = 'payapp_process') like '%''70'', ''71''%', 'M1 최종 payapp_process 는 취소 9/64/70/71 판정을 가진 판(010000)이다');
  perform t((select prosrc from pg_proc where proname = 'payapp_process') not like '%''16''%', 'M2 최종 payapp_process 에 16 분기가 없다');
  perform t((select price_won from plans where code='business') = 42900, 'M3 060000 뒤 business 청구액 42900');
  perform t((select string_agg(code||'='||won||'/'||charge_won, ',' order by code) from credit_packs) = 'pack1=4900/5390,pack2=22000/24200,pack3=78400/86240', 'M4 credit_packs 공급가와 청구액 분리');

  -- R: 원문 가림
  rid := payapp_receive('{"encBill":"PLAIN","linkkey":"K","linkval":"V","hash":"H","mul_no":"z"}'::jsonb, true);
  perform t((select not (raw ?| array['encBill','linkkey','linkval','hash']) from payapp_notices where id = rid), 'R1 payapp_receive 는 encBill linkkey linkval hash 를 저장하지 않는다');

  -- C: 카드 등록
  insert into workspaces (plan) values ('free') returning id into w;
  r := card(w);
  perform t(r = 'processed' and (select card_mask from workspace_billing_cards where workspace_id = w) = '****4321', 'C1 카드 등록 통보 처리, 끝 4자리만 남긴다: ' || r);
  perform t(not exists (select 1 from payapp_notices where raw ? 'encBillCt' and state <> 'received'), 'C2 처리 뒤 원문에 암호문도 남지 않는다');
  perform t(not exists (select 1 from payapp_notices where state <> 'received' and (raw ? 'buyerPhone' or raw ? 'buyerName')), 'C2b 처리 뒤 원문에 구매자 이름과 전화번호가 남지 않는다(카드 표에만)');
  perform t((select count(*) from evs where ws = w and type = 'billing.card_registered' and not (payload::text like '%v1.x%')) = 1, 'C3 billing.card_registered 이벤트 1건, 암호문 없음');
  perform t(card(w) = 'duplicate', 'C4 같은 billNo 재통보는 duplicate');
  r := cardn(jsonb_build_object('var1', w || ':card', 'billNo', 'B9', 'encBillCt', 'v1.a.b.c'));
  perform t(r = 'processed' and (select bill_no from workspace_billing_cards where workspace_id=w) = 'B9', 'C5 다시 등록하면 교체: ' || r || ' / ' || coalesce((select error from payapp_notices order by id desc limit 1),'-'));
  rid := payapp_receive(jsonb_build_object('var1', w || ':card', 'billNo', 'B10', 'encBillCt', 'v1.a.b.c'), false);
  perform t(payapp_card_process(rid) = 'failed' and (select bill_no from workspace_billing_cards where workspace_id=w) = 'B9', 'C6 검증 안 된 카드 통보는 failed, 카드 그대로');

  -- B: Business 첫 결제(billPay 응답 먼저, 통보 나중)
  b := business_charge_begin(w, 'init:2026-12-25', 42900);
  perform t((b->>'amount')::int = 42900, 'B1 첫 결제 요청 행 금액 42900');
  perform t(business_charge_begin(w, 'init:2026-12-25', 42900) is null, 'B2 같은 회차 두 번째 요청은 null(이중 청구 방지)');
  r := business_charge_result((b->>'id')::uuid, 'paid', 'MB1');
  select plan_renews_at into v from workspaces where id = w;
  perform t(r = 'paid' and (select plan from workspaces where id=w) = 'business' and v > now() + interval '27 days', 'B3 결과 paid 로 Business 활성, 갱신일 약 한 달 뒤: ' || r);
  r := notice(jsonb_build_object('pay_state','4','mul_no','MB1','price','42900','var1', w||':business'));
  perform t(r = 'duplicate' and (select plan_renews_at from workspaces where id=w) = v, 'B4 뒤늦은 통보 4는 duplicate, 갱신일 그대로: ' || r);
  perform t((select count(*) from evs where ws=w and type='payment.paid') = 1, 'B5 payment.paid 이벤트 1건');
  perform t(business_charge_begin(w, 'init:2026-12-26', 42900) is null, 'B6 이미 Business 면 첫 결제 요청 null');
  perform t(business_charge_begin(w, 'x', 53900) is null, 'B7 앱 기대 금액과 요금표가 다르면 null');

  -- B 통보 먼저
  insert into workspaces (plan) values ('free') returning id into w2; perform card(w2, 'B2');
  b := business_charge_begin(w2, 'init:2026-12-25', 42900);
  r := notice(jsonb_build_object('pay_state','4','mul_no','MB2','price','42900','var1', w2||':business'));
  select plan_renews_at into v from workspaces where id = w2;
  perform t(r = 'processed', 'B8 통보 먼저 processed');
  r := business_charge_result((b->>'id')::uuid, 'paid', 'MB2'); raise notice 'INFO B9 r=% renews %/% n=%', r, v, (select plan_renews_at from workspaces where id=w2), (select count(*) from payments where workspace_id=w2 and kind='subscription');
  perform t(r = 'merged' and (select plan_renews_at from workspaces where id=w2) = v and (select count(*) from payments where workspace_id=w2 and kind='subscription') = 1, 'B9 결과 나중이면 merged, 행 1개, 갱신일 한 번만 이동');

  -- U: 결과 모름
  update workspaces set plan_renews_at = now() - interval '1 hour' where id = w;
  select count(*) into n from business_charge_due(now()) d where d.workspace_id = w;
  perform t(n = 1, 'U1 갱신일 지난 Business 는 결제 대상');
  b := business_charge_begin(w, (select cycle from business_charge_due(now()) d where d.workspace_id = w), 42900);
  perform t(business_charge_result((b->>'id')::uuid, 'unknown', null, 'payapp_network') = 'unknown', 'U2 unknown 기록');
  perform t(not exists (select 1 from business_charge_due(now() + interval '3 days') d where d.workspace_id = w), 'U3 unknown 회차는 자동 재청구 대상이 아니다');
  perform t((select count(*) from evs where ws=w and type='payment.unconfirmed') = 1, 'U4 payment.unconfirmed 이벤트');
  -- 30분 넘은 requested
  delete from payments where id = (b->>'id')::uuid;
  b := business_charge_begin(w, to_char(v at time zone 'Asia/Seoul','YYYY-MM-DD')||'-stale', 42900);
  update payments set created_at = now() - interval '31 minutes' where id = (b->>'id')::uuid;
  perform business_charge_due(now());
  perform t((select status from payments where id = (b->>'id')::uuid) = 'unknown', 'U5 30분 넘게 requested 인 행은 unknown 으로 바뀐다');
  delete from payments where id = (b->>'id')::uuid;
end $$;

-- 말일
do $$ begin
  perform t(business_next_renewal('2027-01-31 10:00+09', 31) = '2027-02-28 10:00+09' and business_next_renewal('2027-02-28 10:00+09', 31) = '2027-03-31 10:00+09' and business_next_renewal('2027-03-31 10:00+09', 31) = '2027-04-30 10:00+09' and business_next_renewal('2027-04-30 10:00+09', 31) = '2027-05-31 10:00+09', 'E1 말일 결제일 1-31,2-28,3-31,4-30,5-31');
  perform t(business_next_renewal('2027-12-31 23:30+09', 31) = '2028-01-31 23:30+09' and business_next_renewal('2028-01-31 00:10+09', 31) = '2028-02-29 00:10+09', 'E2 연말과 윤년, KST 자정 근처');
end $$;

-- F: 실패와 유예
do $$
declare w uuid; b jsonb; cyc text; n int; g timestamptz;
begin
  insert into workspaces (plan) values ('free') returning id into w; perform card(w, 'BF');
  perform business_charge_result(((business_charge_begin(w, 'init:2026-12-01', 42900))->>'id')::uuid, 'paid', 'MF0');
  update workspaces set plan_renews_at = now() - interval '1 minute' where id = w;
  cyc := (select cycle from business_charge_due(now()) d where d.workspace_id = w);
  perform t(business_charge_result(((business_charge_begin(w, cyc, 42900))->>'id')::uuid, 'failed', null, 'limit') = 'failed', 'F1 첫 시도 실패');
  select plan_grace_until into g from workspaces where id = w;
  perform t(g between now() + interval '6 days 23 hours' and now() + interval '7 days 1 minute' and (select billing_state from workspaces where id=w) = 'past_due', 'F2 7일 유예 시작');
  perform t(not exists (select 1 from business_charge_due(now() + interval '23 hours') d where d.workspace_id = w), 'F3 유예 시작 + 23시간에는 재시도 없음');
  perform t((select attempt from business_charge_due(now() + interval '1 day 1 minute') d where d.workspace_id = w) = 2, 'F4 +1일에 2번째 시도');
  perform business_charge_result(((business_charge_begin(w, cyc, 42900))->>'id')::uuid, 'failed', null, 'limit');
  perform t(not exists (select 1 from business_charge_due(now() + interval '2 days') d where d.workspace_id = w) and (select attempt from business_charge_due(now() + interval '3 days 1 minute') d where d.workspace_id = w) = 3, 'F5 +3일에 3번째');
  perform business_charge_result(((business_charge_begin(w, cyc, 42900))->>'id')::uuid, 'failed', null, 'limit');
  perform t((select attempt from business_charge_due(now() + interval '5 days 1 minute') d where d.workspace_id = w) = 4, 'F6 +5일에 4번째');
  perform business_charge_result(((business_charge_begin(w, cyc, 42900))->>'id')::uuid, 'failed', null, 'limit');
  perform t(not exists (select 1 from business_charge_due(now() + interval '6 days 23 hours') d where d.workspace_id = w), 'F7 4번 실패 뒤 더 시도 없음');
  perform t((select plan_grace_until from workspaces where id = w) = g, 'F8 재실패가 유예를 늘리지 않는다');
  perform t((select count(*) from evs where ws=w and type='payment.failed') = 4, 'F9 payment.failed 이벤트 4건');
  perform credit_billing_expire(g + interval '1 minute');
  perform t((select plan from workspaces where id = w) = 'free', 'F10 유예 끝나면 Free');
end $$;
do $$
declare w uuid; cyc text; g timestamptz; v timestamptz;
begin
  insert into workspaces (plan) values ('free') returning id into w; perform card(w, 'BG');
  perform business_charge_result(((business_charge_begin(w, 'init:2026-12-01', 42900))->>'id')::uuid, 'paid', 'MG0');
  update workspaces set plan_renews_at = now() - interval '1 minute', billing_anchor_day = extract(day from now() at time zone 'Asia/Seoul') where id = w;
  select plan_renews_at into v from workspaces where id = w;
  cyc := (select cycle from business_charge_due(now()) d where d.workspace_id = w);
  perform business_charge_result(((business_charge_begin(w, cyc, 42900))->>'id')::uuid, 'failed', null, 'x');
  perform business_charge_result(((business_charge_begin(w, cyc, 42900))->>'id')::uuid, 'paid', 'MG1');
  perform t((select status from payments where provider_ref='MG1') = 'paid' and (select plan_grace_until from workspaces where id=w) is null and (select plan_renews_at from workspaces where id=w) = business_next_renewal(v, extract(day from now() at time zone 'Asia/Seoul')::int), 'F11 유예 중 성공하면 유예 해제, 결제일은 밀리지 않음');
  -- 첫 결제 실패는 Free 에 유예를 만들지 않는다
  insert into workspaces (plan) values ('free') returning id into w; perform card(w, 'BH');
  perform business_charge_result(((business_charge_begin(w, 'init:2026-12-25', 42900))->>'id')::uuid, 'failed', null, 'x');
  perform t((select plan = 'free' and plan_grace_until is null from workspaces where id=w), 'F12 첫 결제 실패는 Free 그대로, 유예 없음');
  -- 16, 71 은 실패가 아니다
  insert into workspaces (plan) values ('business') returning id into w;
  perform t(notice(jsonb_build_object('pay_state','16','mul_no','X16','price','42900','var1', w||':business')) = 'ignored' and (select plan_grace_until from workspaces where id=w) is null, 'F13 pay_state 16 은 무시, 유예 없음');
end $$;
