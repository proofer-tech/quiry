-- 워크스페이스 삭제를 예약하거나 행을 지우면, 등록 카드 키를 삭제 대기 표로 먼저 옮기고 카드 행은 지운다(티켓 b7e49997). 앱이 이어서 billDelete 한다.
-- 처리방침의 "카드를 삭제하거나 워크스페이스를 삭제하면 파기" 약속용이다. 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261225093000_payapp_card_deletions.sql
-- 대기 표는 워크스페이스 행이 지워진 뒤에도 키를 들고 있어야 하므로 외래 키를 뗀다.
alter table public.payapp_card_deletions drop constraint if exists payapp_card_deletions_workspace_id_fkey;

create or replace function public.workspace_card_stash() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and not (old.deleted_at is null and new.deleted_at is not null) then return new; end if;
  insert into payapp_card_deletions (workspace_id, bill_no, enc_bill)
    select workspace_id, bill_no, enc_bill from workspace_billing_cards where workspace_id = old.id
    on conflict (workspace_id, bill_no) do nothing;
  delete from workspace_billing_cards where workspace_id = old.id; -- 예약을 되돌려도 카드는 이미 지워졌으니 다시 등록해야 한다
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function public.workspace_card_stash() from public, anon, authenticated;
drop trigger if exists workspace_card_stash_upd on public.workspaces;
create trigger workspace_card_stash_upd before update of deleted_at on public.workspaces for each row execute function public.workspace_card_stash();
drop trigger if exists workspace_card_stash_del on public.workspaces;
create trigger workspace_card_stash_del before delete on public.workspaces for each row execute function public.workspace_card_stash();

-- 워크스페이스 행이 이미 없으면 이벤트는 남기지 않는다(대상이 없다). 그 밖에는 20261225093000 과 같다.
create or replace function public.card_deletion_result(p_id bigint, p_ok boolean, p_error text default null) returns void
language plpgsql security definer set search_path = public as $$
declare d payapp_card_deletions; v_ws boolean;
begin
  select * into d from payapp_card_deletions where payapp_card_deletions.id = p_id for update;
  if not found or d.state <> 'pending' then return; end if;
  v_ws := exists (select 1 from workspaces where id = d.workspace_id);
  if p_ok then
    update payapp_card_deletions set state = 'done', enc_bill = null, last_error = null, done_at = now() where payapp_card_deletions.id = p_id;
    if v_ws then perform emit_event(d.workspace_id, 'billing.card_deleted_old', 'billing_card', d.workspace_id, jsonb_build_object('type', 'system'), jsonb_build_object('deletion_id', p_id, 'visibility', 'internal')); end if;
  else
    update payapp_card_deletions set last_error = left(coalesce(p_error, 'error'), 200), claimed_at = null where payapp_card_deletions.id = p_id;
    if v_ws then perform emit_event(d.workspace_id, 'billing.card_delete_failed', 'billing_card', d.workspace_id, jsonb_build_object('type', 'system'),
      jsonb_build_object('deletion_id', p_id, 'attempts', d.attempts, 'error', left(coalesce(p_error, 'error'), 200), 'visibility', 'internal')); end if;
  end if;
end $$;
revoke all on function public.card_deletion_result(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.card_deletion_result(bigint, boolean, text) to service_role;
