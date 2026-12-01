-- Free 워크스페이스는 한 계정이 1개까지다. set-plan.sql 로 Partner 를 Free 로 되돌려 소유자의 Free 가 2개 이상이 되면
-- 소유자가 남길 1개를 고르고(keep_free_workspace), 7일 안에 고르지 않으면 cron 이 고른다(keep_free_auto).
-- 나머지는 locked_at 으로 잠근다: 위젯과 앱에서 사라지고 새 문의를 받지 않으며 콘솔은 내보내기만 된다. 데이터는 그대로 둔다.
-- Partner 로 바꾸면 workspaces_plan_unlock 트리거(연락처 잠금 풀기와 같은 자리)가 바로 푼다.
-- 적용 순서: 이 마이그레이션을 코드보다 먼저 적용한다(코드가 locked_at, keep_required_at 을 읽는다).
-- 선행: 20261201040000_contact_lock.sql, 20261201050000_contact_events.sql(emit_event 사용).
-- create_free_workspace(20261201010000)의 "이미 free 있음" 판정은 plan 과 deleted_at 만 본다. 잠긴 것도 plan 이 free 라 그대로 세어지므로
-- 잠긴 걸 두고 새로 만들어 우회하지 못한다(함수를 바꾸지 않는다).
alter table public.workspaces add column if not exists locked_at timestamptz;
alter table public.workspaces add column if not exists keep_required_at timestamptz;

-- 소유자의 남길 1개를 고른다. 고른 것 외 나머지에 locked_at, 모두 keep_required_at 을 지우고 이벤트를 같은 트랜잭션에 남긴다.
create or replace function public.keep_free_workspace(p_owner uuid, p_ws uuid, p_via text default 'console') returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_actor jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('self_signup:' || p_owner::text));
  if not exists (select 1 from workspaces where id = p_ws and owner_account_id = p_owner and plan = 'free'
                 and deleted_at is null and locked_at is null and keep_required_at is not null) then
    raise exception 'not_keepable' using errcode = 'P0001';
  end if;
  v_actor := case when p_via = 'auto' then jsonb_build_object('type', 'system') else jsonb_build_object('type', 'operator', 'id', p_owner) end;
  for r in
    update workspaces set locked_at = now()
    where owner_account_id = p_owner and plan = 'free' and deleted_at is null and locked_at is null and id <> p_ws
    returning id
  loop
    perform emit_event(r.id, 'workspace.locked', 'workspace', r.id, v_actor, jsonb_build_object('reason', 'free_limit', 'visibility', 'internal'));
  end loop;
  update workspaces set keep_required_at = null where owner_account_id = p_owner and keep_required_at is not null;
  perform emit_event(p_ws, 'workspace.kept', 'workspace', p_ws, v_actor, jsonb_build_object('workspace', p_ws, 'via', p_via, 'visibility', 'internal'));
end $$;
revoke all on function public.keep_free_workspace(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.keep_free_workspace(uuid, uuid, text) to service_role;

-- 7일이 지나도 고르지 않은 계정: 최근 문의가 들어온 1개를 남기고 나머지를 잠근다. 문의가 없으면 가장 최근에 만든 것. 처리한 계정 수를 돌려준다.
create or replace function public.keep_free_auto() returns int
language plpgsql security definer set search_path = public as $$
declare o record; v_ws uuid; v_n int := 0;
begin
  for o in select owner_account_id from workspaces
           where plan = 'free' and deleted_at is null and locked_at is null and keep_required_at < now() - interval '7 days' and owner_account_id is not null
           group by owner_account_id loop
    select w.id into v_ws from workspaces w
    where w.owner_account_id = o.owner_account_id and w.plan = 'free' and w.deleted_at is null and w.locked_at is null and w.keep_required_at is not null
    order by (select max(c.created_at) from conversations c where c.workspace_id = w.id) desc nulls last, w.created_at desc, w.id
    limit 1;
    if v_ws is not null then perform keep_free_workspace(o.owner_account_id, v_ws, 'auto'); v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;
revoke all on function public.keep_free_auto() from public, anon, authenticated;
grant execute on function public.keep_free_auto() to service_role;

-- plan 이 바뀐 워크스페이스의 잠금 상태를 맞춘다. free 가 아니게 되면 잠금과 고르기 요구를 지우고, free 가 되어 소유자의 열린 Free 가 2개 이상이면 고르기를 요구한다.
create or replace function public.workspaces_keep_sync(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
declare w record; v_n int; r record;
begin
  select id, plan, owner_account_id, locked_at into w from workspaces where id = p_ws;
  if w.id is null then return; end if;
  if w.plan <> 'free' then
    if w.locked_at is not null then
      update workspaces set locked_at = null where id = p_ws;
      perform emit_event(p_ws, 'workspace.unlocked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('reason', 'plan_changed', 'visibility', 'internal'));
    end if;
    update workspaces set keep_required_at = null where id = p_ws and keep_required_at is not null;
  end if;
  if w.owner_account_id is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('self_signup:' || w.owner_account_id::text));
  select count(*) into v_n from workspaces where owner_account_id = w.owner_account_id and plan = 'free' and deleted_at is null and locked_at is null;
  if v_n >= 2 then
    for r in update workspaces set keep_required_at = now()
             where owner_account_id = w.owner_account_id and plan = 'free' and deleted_at is null and locked_at is null and keep_required_at is null returning id loop
      perform emit_event(r.id, 'workspace.keep_required', 'workspace', r.id, jsonb_build_object('type', 'system'), jsonb_build_object('free_count', v_n, 'visibility', 'internal'));
    end loop;
  else
    update workspaces set keep_required_at = null where owner_account_id = w.owner_account_id and keep_required_at is not null; -- 하나만 남았으면 고를 것이 없다
  end if;
end $$;

-- 연락처 잠금 풀기와 같은 트리거에서 부른다(workspaces_plan_unlock).
create or replace function public.workspaces_unlock_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform contacts_unlock(new.id, 'plan_changed');
  perform workspaces_keep_sync(new.id);
  return null;
end $$;
