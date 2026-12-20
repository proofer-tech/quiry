-- features 시드(티켓 ff222a0a). 지금 Partner 전용인 기능을 그대로 min_plan='partner' 로 옮긴다. Business 에 여는 일은 이 표의 한 줄 수정이다.
-- 앱의 SEED(src/lib/plan-table.ts)와 같아야 한다(scripts/test-plan-table.ts 가 확인한다). 선행: 20261222010000_plans_table.sql. 멱등.
insert into public.features (key, min_plan) values
  ('hide_brand', 'partner'),
  ('skip_link_screen', 'partner'),
  ('consent_auto_notice', 'partner'),
  ('send_senders', 'partner'),
  ('form_embed', 'partner'),
  ('bulk_export', 'partner'),
  ('send_multi_domain', 'partner'),
  ('send_unlimited', 'partner')
on conflict (key) do nothing;
