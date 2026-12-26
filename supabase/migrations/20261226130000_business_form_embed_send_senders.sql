-- 설문 임베드와 여러 사이트 묶음 발신자를 Business 부터 연다(티켓 46bef18a, 2026-12-21 결정). 개별팩(app_pack)으로는 열지 않는다. 멱등.
-- 선행: 20261222020000_plan_features_seed.sql.
update public.features set min_plan = 'business' where key in ('form_embed', 'send_senders');
