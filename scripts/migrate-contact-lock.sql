-- 고객별 잠금(12-01)을 새 규칙(워크스페이스 잠금, 티켓 fd7e3f5c)으로 옮긴다. 20261213020000_contact_over_limit.sql 을 적용한 뒤에 돌린다.
--   psql "$POSTGRES_URL_NON_POOLING" -f scripts/migrate-contact-lock.sql
-- 하는 일: (1) 잠긴 고객의 locked_at 을 모두 풀고 (2) Free 워크스페이스마다 연락처 수를 세어 1,000명 초과면 워크스페이스를 잠근다.
-- 마이그레이션이 같은 일을 이미 했으면 바뀌는 것이 없다(여러 번 돌려도 같다). 지우는 데이터는 없다. 잠김 이벤트는 workspace.contact_locked 로 남는다.
-- 돌리기 전과 후의 수를 보여 준다. 잠긴 워크스페이스의 소유자 목록은 공지 대상이다(docs/over-limit-notice.md).
\echo '--- 전'
select count(*) filter (where locked_at is not null) as contacts_locked, count(distinct workspace_id) filter (where locked_at is not null) as workspaces_with_locked
from public.contacts;

begin;
update public.contacts set locked_at = null where locked_at is not null;
select public.contacts_unlock(id, 'migrate') from public.workspaces where plan = 'free' and deleted_at is null;
commit;

\echo '--- 후'
select (select count(*) from public.contacts where locked_at is not null) as contacts_locked,
       (select count(*) from public.workspaces where contact_locked_at is not null) as workspaces_locked;
\echo '--- 공지 대상(잠긴 워크스페이스, 소유자 메일)'
select w.slug, a.email as owner_email, (select count(*) from public.contacts c where c.workspace_id = w.id and c.merged_into is null) as contacts
from public.workspaces w left join public.accounts a on a.id = w.owner_account_id
where w.contact_locked_at is not null order by w.slug;
