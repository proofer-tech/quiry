-- 설문 잠김 이벤트(2026-12-04). forms_plan_sync 가 잠금 전환 설문마다 form.locked, 해제 전환 설문마다 form.unlocked 를 한 번씩 낸다.
-- 모양은 contact.locked, contact.unlocked 와 같다: actor {type: system}, payload 에 reason(free_limit | plan_changed)과 previous_status(잠기기 전 상태).
-- 이미 잠긴 설문은 갱신 대상에서 빠지므로 다시 동기화해도 중복이 없다. 손으로 하는 상태 변경은 form.status_changed 로 남고 이 함수를 거치지 않는다.
create or replace function public.forms_plan_sync(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan text; r record;
begin
  select plan into v_plan from workspaces where id = p_ws;
  if v_plan is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('form_limit:' || p_ws::text));
  if v_plan = 'free' then
    for r in
      update forms set plan_locked_status = status, status = 'locked'
      where id in (select id from forms where workspace_id = p_ws order by created_at, id offset 1)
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
