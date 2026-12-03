-- quiry 폼 설문 한도(2026-12-04). Free 는 설문 1개(보관한 설문도 센다), Partner 는 제한 없음.
-- 선행: 20261204010000_forms.sql, 20261202030000_free_webhook_limit.sql(workspaces_unlock_trg). 웹훅 한도와 같은 방식이다.

alter table public.forms add column if not exists plan_locked_status text check (plan_locked_status in ('open', 'closed'));
comment on column public.forms.plan_locked_status is 'Free 로 내려가며 잠기기 전 상태. Partner 로 바꾸면 이 상태로 되돌리고 지운다';

-- 추가는 설문이 이미 1개 이상이면 거절한다. 잠긴 설문을 손으로 여는 것도 Free 에서는 거절한다.
create or replace function public.forms_limit_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_plan text;
begin
  select plan into v_plan from workspaces where id = new.workspace_id;
  if v_plan is distinct from 'free' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('form_limit:' || new.workspace_id::text));
  if tg_op = 'INSERT' then
    if exists (select 1 from forms where workspace_id = new.workspace_id) then raise exception 'form_limit' using errcode = 'P0001'; end if;
  else
    raise exception 'form_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists forms_limit_ins on public.forms;
create trigger forms_limit_ins before insert on public.forms
  for each row execute function public.forms_limit_check();
drop trigger if exists forms_limit_upd on public.forms;
create trigger forms_limit_upd before update of status on public.forms
  for each row when (old.status = 'locked' and new.status <> 'locked' and new.plan_locked_status is not null) execute function public.forms_limit_check();

-- 플랜 전환 동기화. Free: 가장 오래된 1개만 두고 나머지(보관 제외)를 잠근다. Partner: 한도로 잠긴 것만 원래 상태로 돌린다.
create or replace function public.forms_plan_sync(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan text;
begin
  select plan into v_plan from workspaces where id = p_ws;
  if v_plan is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('form_limit:' || p_ws::text));
  if v_plan = 'free' then
    update forms set plan_locked_status = status, status = 'locked'
    where id in (select id from forms where workspace_id = p_ws order by created_at, id offset 1)
      and status in ('open', 'closed');
  else
    update forms set status = plan_locked_status, plan_locked_status = null
    where workspace_id = p_ws and plan_locked_status is not null and status = 'locked';
  end if;
end $$;

create or replace function public.workspaces_unlock_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform contacts_unlock(new.id, 'plan_changed');
  perform workspaces_keep_sync(new.id);
  perform webhooks_plan_sync(new.id);
  perform forms_plan_sync(new.id);
  return null;
end $$;

revoke all on function public.forms_limit_check() from public, anon, authenticated;
revoke all on function public.forms_plan_sync(uuid) from public, anon, authenticated;
