-- 메시지 본문 구조: body(평문) + attachments(타입이 붙은 부품 배열)
--
-- body        사람이 읽는 평문. 검색(ilike), 목록 미리보기, 알림 메일과 푸시, 웹훅, MCP 가 이것만 읽어도 뜻이 통해야 한다.
--             첨부만 있는 메시지는 빈 문자열을 허용한다.
-- attachments [{ "type": "<종류>", ...종류별 필드 }]. 순서가 곧 표시 순서다. 화면이 모르는 type 은 그리지 않고 body 만 보인다.
--
-- 지금 정의된 종류
--   faq   { type, q, a }  방문자가 FAQ 를 눌러 문의를 시작했을 때. body 는 질문(q)이다.
-- 새 종류(file, image, 설문 폼 등)는 message_attachments_valid() 에 when 한 줄을 더하는 마이그레이션으로 연다.

create or replace function public.message_attachments_valid(a jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(a) = 'array' and jsonb_array_length(a) <= 20 and not exists (
    select 1 from jsonb_array_elements(a) e
    where not coalesce(jsonb_typeof(e) = 'object' and case e->>'type'
      when 'faq' then jsonb_typeof(e->'q') = 'string' and jsonb_typeof(e->'a') = 'string'
      else false end, false))
$$;

-- 기존 데이터: body 머리말 "[FAQ]\n질문\n답변" 으로 적던 FAQ 메시지를 attachments 로 옮긴다
update public.messages
set attachments = jsonb_build_array(jsonb_build_object('type', 'faq',
      'q', split_part(substr(body, 7), E'\n', 1),
      'a', substr(substr(body, 7), strpos(substr(body, 7), E'\n') + 1))),
    body = split_part(substr(body, 7), E'\n', 1)
where body like E'[FAQ]\n%\n%' and attachments = '[]'::jsonb;

alter table public.messages drop constraint messages_body_check1;
alter table public.messages add constraint messages_body_check
  check (char_length(body) <= 8000 and (body <> '' or attachments <> '[]'::jsonb));
alter table public.messages add constraint messages_attachments_valid check (public.message_attachments_valid(attachments));

drop function public.cmd_contact_send(uuid, uuid, uuid, text, text, text);
create function public.cmd_contact_send(p_device uuid, p_widget uuid, p_conversation uuid, p_body text, p_spot text, p_page_url text,
  p_attachments jsonb default '[]'::jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare d devices; c conversations; m messages; v_new boolean := false;
begin
  -- ponytail: 배포 전 코드가 보내는 "[FAQ]" 머리말을 받아 옮긴다. 새 코드가 배포되면 이 분기는 지워도 된다
  if p_body like E'[FAQ]\n%\n%' and p_attachments = '[]'::jsonb then
    p_attachments := jsonb_build_array(jsonb_build_object('type', 'faq', 'q', split_part(substr(p_body, 7), E'\n', 1),
      'a', substr(substr(p_body, 7), strpos(substr(p_body, 7), E'\n') + 1)));
    p_body := split_part(substr(p_body, 7), E'\n', 1);
  end if;
  select * into d from devices where id = p_device;
  if d.id is null then raise exception 'device_not_found'; end if;
  if p_conversation is null then
    insert into conversations (workspace_id, widget_id, contact_id, spot, page_url)
    values (d.workspace_id, p_widget, d.contact_id, left(p_spot, 60), left(p_page_url, 500)) returning * into c;
    v_new := true;
  else
    select * into c from conversations where id = p_conversation for update;
    if c.id is null or c.contact_id <> d.contact_id then raise exception 'conversation_not_found'; end if;
  end if;

  insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, body, attachments)
  values (d.workspace_id, c.id, 'contact', d.contact_id, p_body, p_attachments) returning * into m;

  update conversations set last_message_at = m.created_at, last_message_preview = preview(p_body), last_message_sender = 'contact',
    operator_unread_count = operator_unread_count + 1, contact_unread_count = 0, contact_last_read_at = m.created_at,
    status = 'open', snoozed_until = null
  where id = c.id;
  update devices set last_active_at = now() where id = d.id;
  update contacts set last_seen_at = now() where id = d.contact_id;

  if v_new then
    perform emit_event(d.workspace_id, 'conversation.opened', 'conversation', c.id,
      jsonb_build_object('type','contact','id',d.contact_id),
      jsonb_build_object('conversation_id', c.id, 'contact_id', d.contact_id, 'widget_id', p_widget));
  elsif c.status <> 'open' then
    perform emit_event(d.workspace_id, 'conversation.reopened', 'conversation', c.id,
      jsonb_build_object('type','contact','id',d.contact_id), jsonb_build_object('conversation_id', c.id, 'contact_id', d.contact_id));
  end if;
  perform emit_event(d.workspace_id, 'message.created', 'conversation', c.id,
    jsonb_build_object('type','contact','id',d.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', d.contact_id, 'message_id', m.id, 'sender_type', 'contact',
      'kind', 'message', 'preview', preview(p_body), 'created_at', m.created_at));
  return jsonb_build_object('conversation_id', c.id, 'message_id', m.id, 'created', v_new);
end $function$;

drop function public.cmd_operator_send(uuid, uuid, text, text);
create function public.cmd_operator_send(p_account uuid, p_conversation uuid, p_body text, p_kind text default 'message'::text,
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

revoke all on function public.cmd_contact_send(uuid, uuid, uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.cmd_operator_send(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_contact_send(uuid, uuid, uuid, text, text, text, jsonb) to service_role;
grant execute on function public.cmd_operator_send(uuid, uuid, text, text, jsonb) to service_role;

notify pgrst, 'reload schema';
