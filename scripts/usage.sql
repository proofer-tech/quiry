-- 워크스페이스별 사용량 집계(읽기 전용). 쓰기 쿼리 없음. 마이그레이션과 뷰도 만들지 않는다.
--   PGOPTIONS='-c default_transaction_read_only=on' psql "$POSTGRES_URL_NON_POOLING" -f scripts/usage.sql
-- 첨부: storage 의 attachments 버킷(경로 <워크스페이스 id>/...) 개수와 합계. 메일: mail_usage(KST 월, sendMail 성공 때 +1, 20261201090000 부터 쌓인다).
-- 문의 수는 conversations, 연락처 수는 contacts(병합으로 사라진 것과 임시 고객 제외). 운영 알림 기준은 src/lib/usage.ts(첨부 1GB, 월 메일 2,000통).
-- 삭제 예약된 워크스페이스는 뺀다. proofer 는 비교용으로 남긴다(알림 대상은 아니다).
with m as (
  select to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM') as cur,
         to_char((now() at time zone 'Asia/Seoul') - interval '1 month', 'YYYY-MM') as prev
), att as (
  select split_part(o.name, '/', 1) as ws, count(*) as files, sum(coalesce((o.metadata->>'size')::bigint, 0)) as bytes
  from storage.objects o where o.bucket_id = 'attachments' group by 1
)
select w.slug, w.plan, w.name, a.email as owner,
  coalesce(att.files, 0) as attach_files,
  coalesce(att.bytes, 0) as attach_bytes,
  round(coalesce(att.bytes, 0) / 1024.0 / 1024.0, 1) as attach_mb,
  coalesce((select u.sent from public.mail_usage u where u.workspace_id = w.id and u.month = m.cur), 0) as mail_this_month,
  coalesce((select u.sent from public.mail_usage u where u.workspace_id = w.id and u.month = m.prev), 0) as mail_last_month,
  (select count(*) from public.conversations c where c.workspace_id = w.id) as conversations,
  (select count(*) from public.contacts c where c.workspace_id = w.id and c.merged_into is null and not c.draft) as contacts,
  (select max(e.created_at) from public.events e where e.workspace_id = w.id and e.type = 'workspace.usage_threshold') as last_alert_at
from public.workspaces w
cross join m
left join public.accounts a on a.id = w.owner_account_id
left join att on att.ws = w.id::text
where w.deleted_at is null
order by attach_bytes desc, mail_this_month desc, w.slug;
