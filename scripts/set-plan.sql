-- Partner 지정(프루퍼 운영 전용). 협의가 끝난 워크스페이스만 켠다. 서비스 키로 접속한 psql 이나 Supabase SQL 편집기에서 실행한다.
--   psql "$POSTGRES_URL_NON_POOLING" -v slug=acme -v plan=partner -f scripts/set-plan.sql
-- Free 로 되돌리면 한도 알림도 다시 켜진다.
update public.workspaces set plan = :'plan', contact_limit_notified_at = null where slug = :'slug' returning slug, plan;
