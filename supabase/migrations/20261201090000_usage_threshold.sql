-- Free 워크스페이스 사용량 운영 알림(막지 않는다, 고객에게 알리지 않는다).
-- 메일 수: 발송 기록이 DB 에 다 남지 않는다(확인 코드 메일의 verification_codes 는 매일 파기되고, 초대와 연락처 한도 안내 메일은 기록이 없다).
--   그래서 sendMail 이 워크스페이스 메일을 Resend 로 보내는 데 성공할 때마다 mail_usage 에 KST 월별로 1을 더한다(mail_usage_bump).
--   세는 것: 알림 어댑터 메일(운영자 알림, 고객 답장 알림), 위젯 확인 코드, 멤버 초대, 연락처 한도 안내.
--   안 세는 것: quiry 계정 확인 코드(워크스페이스 없음), Supabase 인증 메일, 이 운영 알림 메일 자체.
-- 첨부: storage.objects 의 attachments 버킷(경로 <워크스페이스 id>/...)의 개수와 metadata.size 합계.
-- 중복 방지: 알린 기록은 events 의 workspace.usage_threshold 로 남기고 그걸 본다(첨부는 한 번, 메일은 period 달마다 한 번).
-- 적용 순서: 이 마이그레이션을 코드보다 먼저 적용한다(sendMail 집계와 /api/cron/usage 가 쓴다. 집계는 실패해도 발송을 막지 않는다).
-- 되돌리기: drop function public.usage_over(bigint, int); drop function public.mail_usage_bump(uuid); drop table public.mail_usage;
create table if not exists public.mail_usage (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  sent int not null default 0,
  primary key (workspace_id, month)
);
alter table public.mail_usage enable row level security;

create or replace function public.mail_usage_bump(p_ws uuid) returns void
language sql security definer set search_path = public as $$
  insert into mail_usage (workspace_id, month, sent) values (p_ws, to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'), 1)
  on conflict (workspace_id, month) do update set sent = mail_usage.sent + 1
$$;
revoke all on function public.mail_usage_bump(uuid) from public, anon, authenticated;
grant execute on function public.mail_usage_bump(uuid) to service_role;

-- 기준을 넘었는데 아직 알리지 않은 Free 워크스페이스(proofer, 삭제 예약 제외). 기준은 앱(src/lib/usage.ts)이 넘긴다.
create or replace function public.usage_over(p_attach_bytes bigint, p_mail int)
returns table (workspace_id uuid, slug text, name text, owner_email text, metric text, value bigint, lim bigint, period text)
language sql stable security definer set search_path = public, storage as $$
  with ws as (
    select w.id, w.slug, w.name, a.email from workspaces w left join accounts a on a.id = w.owner_account_id
    where w.plan = 'free' and w.slug <> 'proofer' and w.deleted_at is null
  ), m as (select to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM') as cur),
  att as (
    select split_part(o.name, '/', 1) as ws, sum(coalesce((o.metadata->>'size')::bigint, 0))::bigint as bytes
    from storage.objects o where o.bucket_id = 'attachments' group by 1
  ), hit as (
    select ws.*, 'attachments'::text as metric, att.bytes as value, p_attach_bytes as lim, 'all'::text as period
    from ws join att on att.ws = ws.id::text where att.bytes > p_attach_bytes
    union all
    select ws.*, 'mail', u.sent::bigint, p_mail::bigint, m.cur
    from ws join mail_usage u on u.workspace_id = ws.id cross join m where u.month = m.cur and u.sent > p_mail
  )
  select h.id, h.slug, h.name, h.email, h.metric, h.value, h.lim, h.period from hit h
  where not exists (select 1 from events e where e.workspace_id = h.id and e.type = 'workspace.usage_threshold'
                    and e.payload->>'metric' = h.metric and e.payload->>'period' = h.period)
$$;
revoke all on function public.usage_over(bigint, int) from public, anon, authenticated;
grant execute on function public.usage_over(bigint, int) to service_role;
