-- Business 기능 게이트(티켓 79a236d2, 설계/크레딧과-플랜.md). 멱등. 운영 DB 에는 사람이 적용한다.
-- 선행: 20261222010000_plans_table.sql(plans, features, plan_value, can_use), 20261222020000_plan_features_seed.sql(Partner 시드).
-- 1) features: hide_brand 와 bulk_export 는 min_plan 을 business 로 내린다. 시드의 skip_link_screen, consent_auto_notice 는 이 티켓의 이름
--    link_no_interstitial, consent_notice_mail 로 바꾸고, send_multi_domain 은 plans.send_domain_limit 로 대체해 지운다. sms, lms, alimtalk 는 새로 더한다.
--    앱의 SEED(src/lib/plan-table.ts)와 같아야 한다(scripts/test-plan-table.ts 가 이 파일을 읽어 맞춘다).
-- 2) plans.send_domain_limit: 발송 도메인 개수 한도. null 은 무제한. Free 는 1.

update public.features set min_plan = 'business' where key in ('hide_brand', 'bulk_export');
update public.features set key = 'link_no_interstitial', min_plan = 'business' where key = 'skip_link_screen'
  and not exists (select 1 from public.features where key = 'link_no_interstitial');
update public.features set key = 'consent_notice_mail', min_plan = 'business' where key = 'consent_auto_notice'
  and not exists (select 1 from public.features where key = 'consent_notice_mail');
delete from public.features where key in ('skip_link_screen', 'consent_auto_notice', 'send_multi_domain');
insert into public.features (key, min_plan) values
  ('hide_brand', 'business'),
  ('link_no_interstitial', 'business'),
  ('consent_notice_mail', 'business'),
  ('sms', 'business'),
  ('lms', 'business'),
  ('alimtalk', 'business'),
  ('bulk_export', 'business')
on conflict (key) do nothing;

alter table public.plans add column if not exists send_domain_limit int;
update public.plans set send_domain_limit = 1 where code = 'free' and send_domain_limit is null;

-- plan_value: 허용 키에 send_domain_limit 를 더한다(나머지 본문은 20261222010000 과 같다).
create or replace function public.plan_value(p_ws uuid, p_key text) returns bigint
language plpgsql stable security definer set search_path = public as $$
declare w record; v jsonb;
begin
  if p_key not in ('monthly_credits', 'contact_limit', 'workspace_limit', 'form_limit', 'webhook_limit', 'attach_gb', 'send_domain_limit', 'rank') then
    raise exception 'unknown_plan_key:%', p_key;
  end if;
  select plan, plan_override into w from workspaces where id = p_ws;
  if not found then return null; end if;
  if w.plan_override is not null and w.plan_override ? p_key then
    return (w.plan_override ->> p_key)::bigint;
  end if;
  select to_jsonb(p) -> p_key into v from plans p where p.code = w.plan;
  return (v #>> '{}')::bigint;
end $$;
revoke all on function public.plan_value(uuid, text) from public, anon, authenticated;
grant execute on function public.plan_value(uuid, text) to service_role;

-- 발송 도메인: 한도(send_domain_limit)가 있으면 한도 개수 이상일 때 추가를 거절한다. 앱의 addDomain 이 먼저 막지만 트리거가 마지막 방어선이다.
create or replace function public.send_domains_limit_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lim bigint;
begin
  v_lim := plan_value(new.workspace_id, 'send_domain_limit');
  if v_lim is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('send_domain_limit:' || new.workspace_id::text));
  if (select count(*) from send_mail_domains where workspace_id = new.workspace_id) >= v_lim then
    raise exception 'domain_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.send_domains_limit_check() from public, anon, authenticated;
drop trigger if exists send_domains_limit on public.send_mail_domains;
create trigger send_domains_limit before insert on public.send_mail_domains for each row execute function public.send_domains_limit_check();
