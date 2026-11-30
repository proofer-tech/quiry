-- Partner 지정(프루퍼 운영 전용). 협의가 끝난 워크스페이스만 켠다. 서비스 키로 접속한 psql 이나 Supabase SQL 편집기에서 실행한다.
--   psql "$POSTGRES_URL_NON_POOLING" -v slug=acme -v plan=partner -f scripts/set-plan.sql
-- Free 로 되돌리면 한도 알림도 다시 켜진다.
-- plan 이 실제로 바뀌면 events 에 workspace.plan_changed { from, to } 를 한 줄 남긴다(퍼널의 Partner 전환 시각, scripts/funnel.sql). 같은 값으로 다시 실행하면 남기지 않는다.
with old as (
  select id, plan from public.workspaces where slug = :'slug' for update
), upd as (
  update public.workspaces w set plan = :'plan', contact_limit_notified_at = null
  from old where w.id = old.id
  returning w.id, w.slug, w.plan, old.plan as prev
), ev as (
  insert into public.events (workspace_id, type, aggregate_type, aggregate_id, actor, payload)
  select id, 'workspace.plan_changed', 'workspace', id, '{"type":"system","via":"set-plan.sql"}'::jsonb, jsonb_build_object('from', prev, 'to', plan)
  from upd where prev is distinct from plan
)
select slug, plan from upd;
