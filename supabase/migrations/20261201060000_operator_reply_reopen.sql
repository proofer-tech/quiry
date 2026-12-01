-- 종료된 문의에 운영자가 답장하면 다시 연다. note 는 상태를 바꾸지 않는다. DB 함수만 바뀌어 코드 순서 의존 없음.
create or replace function public.cmd_operator_send(p_account uuid, p_conversation uuid, p_body text, p_kind text default 'message'::text,
  p_attachments jsonb default '[]'::jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare c conversations; m messages; v_perm text := case when p_kind = 'note' then 'conversation.note' else 'conversation.reply' end;
begin
  select * into c from conversations where id = p_conversation for update;
  if c.id is null then raise exception 'conversation_not_found'; end if;
  if not account_has_permission(p_account, c.workspace_id, v_perm) then raise exception 'forbidden:%', v_perm; end if;

  insert into messages (workspace_id, conversation_id, sender_type, sender_account_id, kind, body, attachments)
  values (c.workspace_id, c.id, 'operator', p_account, p_kind, p_body, p_attachments) returning * into m;

  if p_kind = 'message' then
    if c.status = 'closed' then
      update conversations set status = 'open', snoozed_until = null where id = c.id;
      perform emit_event(c.workspace_id, 'conversation.reopened', 'conversation', c.id,
        jsonb_build_object('type','operator','id',p_account), jsonb_build_object('conversation_id', c.id, 'contact_id', c.contact_id));
    end if;
    update conversations set last_message_at = m.created_at, last_message_preview = preview(p_body), last_message_sender = 'operator',
      contact_unread_count = contact_unread_count + 1, operator_unread_count = 0,
      assignee_account_id = coalesce(assignee_account_id, p_account)
    where id = c.id;
  end if;
  insert into operator_reads (conversation_id, account_id, last_read_at) values (c.id, p_account, m.created_at)
  on conflict (conversation_id, account_id) do update set last_read_at = excluded.last_read_at;

  perform emit_event(c.workspace_id, 'message.created', 'conversation', c.id,
    jsonb_build_object('type','operator','id',p_account),
    jsonb_build_object('conversation_id', c.id, 'contact_id', c.contact_id, 'message_id', m.id, 'sender_type', 'operator',
      'kind', p_kind, 'preview', preview(p_body), 'created_at', m.created_at,
      'visibility', case when p_kind = 'note' then 'internal' else 'public' end));
  return jsonb_build_object('conversation_id', c.id, 'message_id', m.id);
end $function$;
revoke all on function public.cmd_operator_send(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_operator_send(uuid, uuid, text, text, jsonb) to service_role;
notify pgrst, 'reload schema';
