-- 약관 변경 고지(그룹 발송 change)의 예약 취소. 운영 DB 에는 사람이 적용한다(멱등). 코드보다 먼저 적용한다.
-- 전에는 일반 발송처럼 임시 저장으로 돌아가 본문 없는 초안이 남고, 판에는 고지가 걸린 채(notify = consenters)라 다시 걸 수 없었다(notice_exists).
-- 이제 change 그룹은 발송을 지우고, 아직 안 나간 안내 기록을 지우고, 판을 "고지 없음"으로 되돌린다. 이벤트는 send.canceled 와 consent.text_notice_canceled 다.
-- 일반 발송과 다른 그룹(result, reconfirm)의 동작은 그대로다. 되돌리기: 20261207010000_send.sql 의 cmd_send_cancel 로 다시 만든다.
create or replace function public.cmd_send_cancel(p_ws uuid, p_actor jsonb, p_id uuid, p_reason text default 'operator')
returns void language plpgsql security definer set search_path = public as $$
declare v sends; v_text uuid; v_item uuid;
begin
  select * into v from sends where id = p_id and workspace_id = p_ws and deleted_at is null for update;
  if not found then raise exception 'send_not_found' using errcode = 'P0002'; end if;
  if v.status <> 'scheduled' then raise exception 'send_not_scheduled' using errcode = 'P0001'; end if;
  if v.group_kind = 'change' then
    -- 받는 사람을 지우면 recipient_id 가 비므로 기록을 먼저 지운다. 남겨 두면 다시 건 고지가 (고객, 항목, 종류, 판) 고유 키에 걸려 기록되지 않는다
    delete from consent_notices where workspace_id = p_ws and kind = 'change' and cycle_key = v.group_key and sent_at is null
      and recipient_id in (select id from send_recipients where send_id = p_id);
    delete from send_recipients where send_id = p_id;
    update sends set status = 'canceled', deleted_at = now(), recipient_count = 0, updated_at = now() where id = p_id;
    perform set_config('quiry.consent_cmd', '1', true); -- consent_* 쓰기 가드(cmd_consent 와 같은 표지)
    perform set_config('quiry.notice_fix', '1', true);
    update consent_texts set notify = 'none', notify_unfavorable = false, notify_at = null, notice_message = null, notice_reason = null, notice_reason_text = null
      where workspace_id = p_ws and id::text = v.group_key and notify = 'consenters' returning id, item_id into v_text, v_item;
    perform set_config('quiry.notice_fix', '', true);
    perform set_config('quiry.consent_cmd', '', true);
    if v_text is not null then
      perform emit_event(p_ws, 'consent.text_notice_canceled', 'consent_text', v_text, p_actor,
        jsonb_build_object('item_id', v_item, 'send_id', p_id, 'reason', p_reason, 'visibility', 'internal'));
    end if;
  else
    delete from send_recipients where send_id = p_id;
    update sends set status = 'draft', scheduled_at = null, recipient_count = 0, excluded = '{}', updated_at = now() where id = p_id;
  end if;
  perform emit_event(p_ws, 'send.canceled', 'send', p_id, p_actor, jsonb_build_object('send_id', p_id, 'kind', 'mail', 'subject', v.subject, 'reason', p_reason)
    || case when v.group_kind is null then '{}'::jsonb else jsonb_build_object('group_kind', v.group_kind, 'group_key', v.group_key) end);
end $$;
revoke all on function public.cmd_send_cancel(uuid, jsonb, uuid, text) from public, anon, authenticated;
grant execute on function public.cmd_send_cancel(uuid, jsonb, uuid, text) to service_role;
