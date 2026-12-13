-- Free 연락처 1,000명 한도에서 임시(draft) 고객을 세지 않는다(티켓 9d2fced8, 요청 d9ba277a).
-- 20261213020000 의 contacts_unlock 에서 세는 조건에 draft = false 만 더한다. 임시 고객은 연락처가 없으므로 한도와 무관하다.
-- 임시 고객이 이름이나 식별 필드를 얻어 일반 고객이 되는 순간(draft true -> false)에도 다시 센다. 그때 1,000명을 넘으면 워크스페이스가 잠긴다.
-- 선행: 20261213020000_contact_over_limit.sql, 20261213110000_contact_draft.sql.
create or replace function public.contacts_unlock(p_ws uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan text; v_n int; v_at timestamptz;
begin
  select plan into v_plan from workspaces where id = p_ws;
  if v_plan is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('contact_limit:' || p_ws::text));
  select contact_locked_at into v_at from workspaces where id = p_ws;
  v_n := 0;
  if v_plan = 'free' then
    select count(*) into v_n from contacts where workspace_id = p_ws and merged_into is null and not draft;
  end if;
  if v_n > 1000 and v_at is null then
    update workspaces set contact_locked_at = now() where id = p_ws;
    perform emit_event(p_ws, 'workspace.contact_locked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('contacts', v_n, 'reason', p_reason, 'visibility', 'internal'));
  elsif v_n <= 1000 and v_at is not null then
    update workspaces set contact_locked_at = null where id = p_ws;
    perform emit_event(p_ws, 'workspace.contact_unlocked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('contacts', v_n, 'reason', p_reason, 'visibility', 'internal'));
  end if;
end $$;
revoke all on function public.contacts_unlock(uuid, text) from public, anon, authenticated;

-- draft 가 바뀌면 다시 센다. 열 지정(update of draft)은 before 트리거가 바꾼 값에 안 걸리므로 쓰지 않고 값 비교로 건다.
drop trigger if exists contacts_unlock_draft on public.contacts;
create trigger contacts_unlock_draft after update on public.contacts for each row
  when (old.draft is distinct from new.draft) execute function public.contacts_unlock_trg();

-- 지금 임시 고객 때문에 잘못 잠긴 Free 워크스페이스를 새 기준으로 맞춘다.
select public.contacts_unlock(id, 'draft_excluded') from public.workspaces where plan = 'free' and contact_locked_at is not null;
