-- Free 워크스페이스 웹훅 1개 한도(2026-12-02). 적용 순서: 이 마이그레이션을 코드보다 먼저 적용한다.
-- 선행: 20261201080000_keep_free_workspace.sql(workspaces_unlock_trg 정의)이 먼저 적용되어 있어야 한다.
-- 웹훅 = channel_adapters.kind='webhook'. 워크스페이스 공통(widget_id null)과 사이트별을 합쳐 센다. Partner 는 제한 없음.

alter table public.channel_adapters add column if not exists plan_disabled_at timestamptz;
comment on column public.channel_adapters.plan_disabled_at is 'Free 로 내려가며 한도 때문에 꺼진 시각. Partner 로 바꾸면 다시 켜고 지운다';

-- 한도 판정 한 번 더(콘솔과 MCP 가 못 막아도 DB 가 막는다). 추가는 웹훅이 이미 1개 이상이면, 켜기는 다른 웹훅이 켜져 있으면 거절한다.
create or replace function public.webhooks_limit_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_n int;
begin
  if new.kind <> 'webhook' then return new; end if;
  if tg_op = 'UPDATE' then new.plan_disabled_at := null; end if; -- 손으로 켠 웹훅은 한도로 꺼진 표시를 지운다(Partner 로 바꿀 때 다시 켜지 않는다)
  select plan into v_plan from workspaces where id = new.workspace_id;
  if v_plan is distinct from 'free' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('webhook_limit:' || new.workspace_id::text)); -- 동시 추가가 같은 자리를 차지하지 않게 직렬화
  if tg_op = 'INSERT' then
    select count(*) into v_n from channel_adapters where workspace_id = new.workspace_id and kind = 'webhook';
  else
    select count(*) into v_n from channel_adapters where workspace_id = new.workspace_id and kind = 'webhook' and enabled and id <> new.id;
  end if;
  if v_n >= 1 then raise exception 'webhook_limit' using errcode = 'P0001'; end if;
  return new;
end $$;

drop trigger if exists channel_adapters_webhook_limit_ins on public.channel_adapters;
create trigger channel_adapters_webhook_limit_ins before insert on public.channel_adapters
  for each row when (new.kind = 'webhook') execute function public.webhooks_limit_check();
drop trigger if exists channel_adapters_webhook_limit_upd on public.channel_adapters;
create trigger channel_adapters_webhook_limit_upd before update of enabled on public.channel_adapters
  for each row when (new.kind = 'webhook' and old.enabled = false and new.enabled = true) execute function public.webhooks_limit_check();

-- 플랜 전환 동기화. Free: 켜진 웹훅 중 가장 오래된 1개만 두고 나머지를 끈다(지우지 않는다). Partner: 한도 때문에 꺼진 것만 다시 켠다.
create or replace function public.webhooks_plan_sync(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan text; r record;
begin
  select plan into v_plan from workspaces where id = p_ws;
  if v_plan is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('webhook_limit:' || p_ws::text));
  if v_plan = 'free' then
    for r in
      update channel_adapters set enabled = false, plan_disabled_at = now()
      where id in (select id from channel_adapters where workspace_id = p_ws and kind = 'webhook' and enabled order by created_at, id offset 1)
      returning id
    loop
      perform emit_event(p_ws, 'webhook.plan_disabled', 'webhook', r.id, jsonb_build_object('type', 'system'), jsonb_build_object('reason', 'plan_changed', 'visibility', 'internal'));
    end loop;
  else
    for r in
      update channel_adapters set enabled = true, plan_disabled_at = null
      where workspace_id = p_ws and kind = 'webhook' and plan_disabled_at is not null
      returning id
    loop
      perform emit_event(p_ws, 'webhook.plan_enabled', 'webhook', r.id, jsonb_build_object('type', 'system'), jsonb_build_object('reason', 'plan_changed', 'visibility', 'internal'));
    end loop;
  end if;
end $$;

-- 기존 호출(contacts_unlock, workspaces_keep_sync)은 그대로 두고 웹훅 동기화를 더한다.
create or replace function public.workspaces_unlock_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform contacts_unlock(new.id, 'plan_changed');
  perform workspaces_keep_sync(new.id);
  perform webhooks_plan_sync(new.id);
  return null;
end $$;

revoke all on function public.webhooks_limit_check() from public, anon, authenticated;
revoke all on function public.webhooks_plan_sync(uuid) from public, anon, authenticated;
