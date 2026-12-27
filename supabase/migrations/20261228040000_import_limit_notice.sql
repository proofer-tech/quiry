-- 가져오기만으로 메일이 나가지 않게 한다(티켓 c19d9223, 요구 a1a7919e 번호 30). 멱등.
-- 가져오기로 만든 고객(import_id)이 한도에 닿아도 workspace.contact_limit_reached 를 남기지 않는다(운영자 메일이 나가는 이벤트다).
-- 알림 시각(contact_limit_notified_at)은 비워 두어, 다음에 직접 들어온 고객 때 한 번 알린다.
-- 선행: 20261222010000_plans_table.sql. 다른 가져오기 마이그레이션과 순서가 없다. 운영 적용은 사용자 승인 뒤에 한다.
-- 되돌리는 SQL: 20261222010000_plans_table.sql 의 contacts_plan_notify 를 다시 적용한다.
create or replace function public.contacts_plan_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lim bigint; v_n int; v_hit boolean;
begin
  if new.import_id is not null then return null; end if;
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
