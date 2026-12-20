-- 플랜별 값을 plans 표 한 곳에 둔다(설계/크레딧과-플랜.md 2절, 9절 1번, 티켓 d97babb1). 동작은 그대로다.
-- 운영 DB 에는 사람이 적용한다. 멱등. 기존 마이그레이션은 고치지 않고 아래에서 함수를 create or replace 한다.
-- 전: 트리거와 함수가 plan 이 'free' 인지와 숫자 1000 을 직접 비교했다. 후: plan_value(ws, key) 가 plans 표(와 plan_override)를 읽는다.
-- null 한도는 무제한이다. Business 를 추가해도 "free 가 아니면 무제한" 분기로 빠지지 않는다.
-- 선행: 20261215050000_contact_soft_delete.sql(contacts_unlock 의 최신 정의), 20261204070000_forms_lock_events.sql, 20261202030000_free_webhook_limit.sql.

create table if not exists public.plans (
  code text primary key,
  monthly_credits bigint,
  contact_limit int,
  workspace_limit int,
  form_limit int,
  webhook_limit int,
  attach_gb int,
  rank int not null unique
);
comment on table public.plans is '플랜별 값. null 은 무제한(partner 의 monthly_credits 는 계약값이라 plan_override 로 덮는다). rank 는 기능 등급이다.';
insert into public.plans (code, monthly_credits, contact_limit, workspace_limit, form_limit, webhook_limit, attach_gb, rank) values
  ('free',     100000,  1000,   1,    1,    1,    1,    0),
  ('business', 1000000, 100000, null, null, null, 100,  10),
  ('partner',  null,    null,   null, null, null, null, 20)
on conflict (code) do nothing;

create table if not exists public.features (
  key text primary key,
  min_plan text not null references public.plans (code)
);
comment on table public.features is '기능별 최소 플랜. can_use(ws, key) 가 plans.rank 로 비교한다. 행은 기능을 붙이는 티켓이 더한다.';

alter table public.plans enable row level security;
alter table public.features enable row level security;
revoke all on public.plans, public.features from anon, authenticated;

alter table public.workspaces add column if not exists plan_override jsonb;
comment on column public.workspaces.plan_override is 'Partner 계약값. plans 의 열 이름이 키이면 그 값으로 덮고(null 은 무제한), features 객체의 키는 can_use 를 덮는다.';
alter table public.workspaces drop constraint if exists workspaces_plan_valid;
alter table public.workspaces add constraint workspaces_plan_valid check (plan in ('free', 'business', 'partner'));

-- 워크스페이스의 plans 값 하나. plan_override 에 같은 키가 있으면 그 값(json null 이면 무제한). 없는 워크스페이스는 null 이라
-- 호출하는 쪽이 존재를 따로 확인해야 한다. 키가 plans 의 숫자 열이 아니면 예외다(오타가 무제한으로 읽히지 않게).
create or replace function public.plan_value(p_ws uuid, p_key text) returns bigint
language plpgsql stable security definer set search_path = public as $$
declare w record; v jsonb;
begin
  if p_key not in ('monthly_credits', 'contact_limit', 'workspace_limit', 'form_limit', 'webhook_limit', 'attach_gb', 'rank') then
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

-- 기능 판정: plan_override.features[key] 가 true/false 이면 그 값, 아니면 워크스페이스 rank >= 기능 min_plan 의 rank. 모르는 기능은 false.
create or replace function public.can_use(p_ws uuid, p_key text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare o jsonb; v_rank bigint; v_min int;
begin
  select plan_override -> 'features' -> p_key into o from workspaces where id = p_ws;
  if jsonb_typeof(o) = 'boolean' then return (o #>> '{}')::boolean; end if;
  select p.rank into v_min from features f join plans p on p.code = f.min_plan where f.key = p_key;
  if v_min is null then return false; end if;
  v_rank := plan_value(p_ws, 'rank');
  return v_rank is not null and v_rank >= v_min;
end $$;

revoke all on function public.plan_value(uuid, text) from public, anon, authenticated;
revoke all on function public.can_use(uuid, text) from public, anon, authenticated;
grant execute on function public.plan_value(uuid, text), public.can_use(uuid, text) to service_role;

-- 연락처: 한도(contact_limit)를 넘으면 워크스페이스를 잠근다. 지운 고객, 병합된 고객, 초안은 세지 않는다. null 한도는 세지 않고 풀어 둔다.
create or replace function public.contacts_unlock(p_ws uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_lim bigint; v_n int; v_at timestamptz;
begin
  select plan into v_plan from workspaces where id = p_ws;
  if v_plan is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('contact_limit:' || p_ws::text));
  select contact_locked_at into v_at from workspaces where id = p_ws;
  v_lim := plan_value(p_ws, 'contact_limit');
  v_n := 0;
  if v_lim is not null then
    select count(*) into v_n from contacts where workspace_id = p_ws and merged_into is null and not draft and deleted_at is null;
  end if;
  v_lim := coalesce(v_lim, 2147483647);
  if v_n > v_lim and v_at is null then
    update workspaces set contact_locked_at = now() where id = p_ws;
    perform emit_event(p_ws, 'workspace.contact_locked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('contacts', v_n, 'reason', p_reason, 'visibility', 'internal'));
  elsif v_n <= v_lim and v_at is not null then
    update workspaces set contact_locked_at = null where id = p_ws;
    perform emit_event(p_ws, 'workspace.contact_unlocked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('contacts', v_n, 'reason', p_reason, 'visibility', 'internal'));
  end if;
end $$;
revoke all on function public.contacts_unlock(uuid, text) from public, anon, authenticated;

-- 한도에 닿은 첫 시점에 한 번 알린다(contact_limit_notified_at). 한도가 없으면 알리지 않는다.
create or replace function public.contacts_plan_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lim bigint; v_n int; v_hit boolean;
begin
  v_lim := plan_value(new.workspace_id, 'contact_limit');
  if v_lim is null then return null; end if;
  select count(*) into v_n from contacts where workspace_id = new.workspace_id and merged_into is null;
  if v_n < v_lim then return null; end if;
  update workspaces set contact_limit_notified_at = now() where id = new.workspace_id and contact_limit_notified_at is null returning true into v_hit;
  if v_hit then
    perform emit_event(new.workspace_id, 'workspace.contact_limit_reached', 'workspace', new.workspace_id, jsonb_build_object('type','system'),
      jsonb_build_object('workspace_id', new.workspace_id, 'limit', v_lim, 'visibility', 'internal'));
  end if;
  return null;
end $$;
revoke all on function public.contacts_plan_notify() from public, anon, authenticated;

-- 웹훅: 한도(webhook_limit)가 있으면 추가는 한도 개수 이상이면, 켜기는 다른 켜진 웹훅이 한도 개수 이상이면 거절한다.
create or replace function public.webhooks_limit_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lim bigint; v_n int;
begin
  if new.kind <> 'webhook' then return new; end if;
  if tg_op = 'UPDATE' then new.plan_disabled_at := null; end if;
  v_lim := plan_value(new.workspace_id, 'webhook_limit');
  if v_lim is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('webhook_limit:' || new.workspace_id::text));
  if tg_op = 'INSERT' then
    select count(*) into v_n from channel_adapters where workspace_id = new.workspace_id and kind = 'webhook';
  else
    select count(*) into v_n from channel_adapters where workspace_id = new.workspace_id and kind = 'webhook' and enabled and id <> new.id;
  end if;
  if v_n >= v_lim then raise exception 'webhook_limit' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke all on function public.webhooks_limit_check() from public, anon, authenticated;

-- 플랜 전환 동기화. 한도가 있으면 켜진 웹훅 중 오래된 것부터 한도 개수만 두고 나머지를 끈다. 한도가 없으면 한도 때문에 꺼진 것만 다시 켠다.
create or replace function public.webhooks_plan_sync(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_lim bigint; r record;
begin
  select plan into v_plan from workspaces where id = p_ws;
  if v_plan is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('webhook_limit:' || p_ws::text));
  v_lim := plan_value(p_ws, 'webhook_limit');
  if v_lim is not null then
    for r in
      update channel_adapters set enabled = false, plan_disabled_at = now()
      where id in (select id from channel_adapters where workspace_id = p_ws and kind = 'webhook' and enabled order by created_at, id offset v_lim)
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
revoke all on function public.webhooks_plan_sync(uuid) from public, anon, authenticated;

-- 폼: 한도(form_limit)가 있으면 추가는 보관한 설문까지 센 개수가 한도 이상이면 거절하고, 잠긴 설문을 손으로 여는 것도 거절한다.
create or replace function public.forms_limit_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lim bigint;
begin
  v_lim := plan_value(new.workspace_id, 'form_limit');
  if v_lim is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('form_limit:' || new.workspace_id::text));
  if tg_op = 'INSERT' then
    if (select count(*) from forms where workspace_id = new.workspace_id) >= v_lim then raise exception 'form_limit' using errcode = 'P0001'; end if;
  else
    raise exception 'form_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.forms_limit_check() from public, anon, authenticated;

-- 플랜 전환 동기화. 한도가 있으면 오래된 것부터 한도 개수만 두고 나머지(보관 제외)를 잠근다. 한도가 없으면 한도로 잠긴 것만 원래 상태로 돌린다.
create or replace function public.forms_plan_sync(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_lim bigint; r record;
begin
  select plan into v_plan from workspaces where id = p_ws;
  if v_plan is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('form_limit:' || p_ws::text));
  v_lim := plan_value(p_ws, 'form_limit');
  if v_lim is not null then
    for r in
      update forms set plan_locked_status = status, status = 'locked'
      where id in (select id from forms where workspace_id = p_ws order by created_at, id offset v_lim)
        and status in ('open', 'closed')
      returning id, plan_locked_status as prev
    loop
      perform emit_event(p_ws, 'form.locked', 'form', r.id, jsonb_build_object('type','system'),
        jsonb_build_object('form_id', r.id, 'reason', 'free_limit', 'previous_status', r.prev, 'visibility', 'internal'));
    end loop;
  else
    for r in
      update forms set status = plan_locked_status, plan_locked_status = null
      where workspace_id = p_ws and plan_locked_status is not null and status = 'locked'
      returning id, status as prev
    loop
      perform emit_event(p_ws, 'form.unlocked', 'form', r.id, jsonb_build_object('type','system'),
        jsonb_build_object('form_id', r.id, 'reason', 'plan_changed', 'previous_status', r.prev, 'visibility', 'internal'));
    end loop;
  end if;
end $$;
revoke all on function public.forms_plan_sync(uuid) from public, anon, authenticated;

-- 계정당 소유 워크스페이스 개수: workspace_limit 가 있는 플랜(Free)이 세는 대상이다. 아래 네 함수가 같은 조건을 쓴다.
-- 새 워크스페이스는 늘 Free 로 만든다(셀프 가입). 이미 한도 대상 워크스페이스가 있으면 거절한다.
create or replace function public.create_free_workspace(
  p_owner uuid, p_slug text, p_name text, p_widget_key text, p_widget_name text, p_origins text[]
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_w uuid;
begin
  perform pg_advisory_xact_lock(hashtext('self_signup:' || p_owner::text));
  if exists (select 1 from workspaces w where w.owner_account_id = p_owner and plan_value(w.id, 'workspace_limit') is not null and w.deleted_at is null) then
    raise exception 'free_limit' using errcode = 'P0001';
  end if;
  if (select count(*) from workspaces where owner_account_id = p_owner and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into workspaces (slug, name, owner_account_id, plan) values (p_slug, p_name, p_owner, 'free') returning id into v_ws;
  insert into memberships (workspace_id, account_id, status) values (v_ws, p_owner, 'active');
  insert into widgets (workspace_id, key, name, display_name, allowed_origins) values (v_ws, p_widget_key, p_widget_name, p_widget_name, p_origins) returning id into v_w;
  return jsonb_build_object('workspace_id', v_ws, 'widget_id', v_w);
end $$;
revoke all on function public.create_free_workspace(uuid, text, text, text, text, text[]) from public, anon, authenticated;
grant execute on function public.create_free_workspace(uuid, text, text, text, text, text[]) to service_role;

create or replace function public.keep_free_workspace(p_owner uuid, p_ws uuid, p_via text default 'console') returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_actor jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('self_signup:' || p_owner::text));
  if not exists (select 1 from workspaces w where w.id = p_ws and w.owner_account_id = p_owner and plan_value(w.id, 'workspace_limit') is not null
                 and w.deleted_at is null and w.locked_at is null and w.keep_required_at is not null) then
    raise exception 'not_keepable' using errcode = 'P0001';
  end if;
  v_actor := case when p_via = 'auto' then jsonb_build_object('type', 'system') else jsonb_build_object('type', 'operator', 'id', p_owner) end;
  for r in
    update workspaces w set locked_at = now()
    where w.owner_account_id = p_owner and plan_value(w.id, 'workspace_limit') is not null and w.deleted_at is null and w.locked_at is null and w.id <> p_ws
    returning w.id
  loop
    perform emit_event(r.id, 'workspace.locked', 'workspace', r.id, v_actor, jsonb_build_object('reason', 'free_limit', 'visibility', 'internal'));
  end loop;
  update workspaces set keep_required_at = null where owner_account_id = p_owner and keep_required_at is not null;
  perform emit_event(p_ws, 'workspace.kept', 'workspace', p_ws, v_actor, jsonb_build_object('workspace', p_ws, 'via', p_via, 'visibility', 'internal'));
end $$;
revoke all on function public.keep_free_workspace(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.keep_free_workspace(uuid, uuid, text) to service_role;

create or replace function public.keep_free_auto() returns int
language plpgsql security definer set search_path = public as $$
declare o record; v_ws uuid; v_n int := 0;
begin
  for o in select w.owner_account_id from workspaces w
           where plan_value(w.id, 'workspace_limit') is not null and w.deleted_at is null and w.locked_at is null and w.keep_required_at < now() - interval '7 days' and w.owner_account_id is not null
           group by w.owner_account_id loop
    select w.id into v_ws from workspaces w
    where w.owner_account_id = o.owner_account_id and plan_value(w.id, 'workspace_limit') is not null and w.deleted_at is null and w.locked_at is null and w.keep_required_at is not null
    order by (select max(c.created_at) from conversations c where c.workspace_id = w.id) desc nulls last, w.created_at desc, w.id
    limit 1;
    if v_ws is not null then perform keep_free_workspace(o.owner_account_id, v_ws, 'auto'); v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;
revoke all on function public.keep_free_auto() from public, anon, authenticated;
grant execute on function public.keep_free_auto() to service_role;

create or replace function public.workspaces_keep_sync(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
declare w record; v_n int; r record; v_capped boolean;
begin
  select id, plan, owner_account_id, locked_at into w from workspaces where id = p_ws;
  if w.id is null then return; end if;
  v_capped := plan_value(p_ws, 'workspace_limit') is not null;
  if not v_capped then
    if w.locked_at is not null then
      update workspaces set locked_at = null where id = p_ws;
      perform emit_event(p_ws, 'workspace.unlocked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('reason', 'plan_changed', 'visibility', 'internal'));
    end if;
    update workspaces set keep_required_at = null where id = p_ws and keep_required_at is not null;
  end if;
  if w.owner_account_id is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('self_signup:' || w.owner_account_id::text));
  select count(*) into v_n from workspaces x where x.owner_account_id = w.owner_account_id and plan_value(x.id, 'workspace_limit') is not null and x.deleted_at is null and x.locked_at is null;
  if v_n >= 2 then
    for r in update workspaces x set keep_required_at = now()
             where x.owner_account_id = w.owner_account_id and plan_value(x.id, 'workspace_limit') is not null and x.deleted_at is null and x.locked_at is null and x.keep_required_at is null returning x.id loop
      perform emit_event(r.id, 'workspace.keep_required', 'workspace', r.id, jsonb_build_object('type', 'system'), jsonb_build_object('free_count', v_n, 'visibility', 'internal'));
    end loop;
  else
    update workspaces set keep_required_at = null where owner_account_id = w.owner_account_id and keep_required_at is not null;
  end if;
end $$;

-- 사용량 운영 알림 대상: 첨부 1GB 와 메일 기준(앱이 넘긴다)은 Free 의 값이라 rank 0 플랜만 본다.
-- ponytail: Business 의 첨부 100GB 알림은 크레딧 티켓에서 attach_gb 로 기준을 바꿀 때 더한다.
create or replace function public.usage_over(p_attach_bytes bigint, p_mail int)
returns table (workspace_id uuid, slug text, name text, owner_email text, metric text, value bigint, lim bigint, period text)
language sql stable security definer set search_path = public, storage as $$
  with ws as (
    select w.id, w.slug, w.name, a.email from workspaces w left join accounts a on a.id = w.owner_account_id
    join plans p on p.code = w.plan
    where p.rank = 0 and w.slug <> 'proofer' and w.deleted_at is null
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

-- plan_override 가 바뀌어도(Partner 계약값) 한도 동기화가 돌게 트리거 조건을 넓힌다.
drop trigger if exists workspaces_plan_unlock on public.workspaces;
create trigger workspaces_plan_unlock after update of plan, plan_override on public.workspaces for each row
  when (old.plan is distinct from new.plan or old.plan_override is distinct from new.plan_override) execute function public.workspaces_unlock_trg();
