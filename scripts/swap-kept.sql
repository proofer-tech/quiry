-- 남길 워크스페이스 바꾸기(프루퍼 운영 전용, 도입 문의로 받은 요청). 지금 남긴 것을 잠그고 요청한 것을 연다.
--   psql "$POSTGRES_URL_NON_POOLING" -v from=acme -v to=other -f scripts/swap-kept.sql
-- 같은 소유자의 Free 워크스페이스끼리만 바꾼다. 위젯 설정 캐시는 최대 60초 뒤 풀린다.
with f as (select id, owner_account_id from public.workspaces where slug = :'from' and plan = 'free' and deleted_at is null and locked_at is null for update),
     t as (select w.id from public.workspaces w, f where w.slug = :'to' and w.owner_account_id = f.owner_account_id and w.plan = 'free' and w.deleted_at is null and w.locked_at is not null for update of w),
     lk as (update public.workspaces set locked_at = now() where id in (select id from f) and exists (select 1 from t) returning id),
     ul as (update public.workspaces set locked_at = null where id in (select id from t) and exists (select 1 from lk) returning id),
     e1 as (select public.emit_event(id, 'workspace.locked', 'workspace', id, '{"type":"system","via":"swap-kept.sql"}'::jsonb, '{"reason":"free_limit","visibility":"internal"}'::jsonb) from lk),
     e2 as (select public.emit_event(id, 'workspace.kept', 'workspace', id, '{"type":"system","via":"swap-kept.sql"}'::jsonb, jsonb_build_object('workspace', id, 'via', 'console', 'visibility', 'internal')) from ul)
select (select count(*) from lk) as locked, (select count(*) from ul) as unlocked, (select count(*) from e1) + (select count(*) from e2) as events;
