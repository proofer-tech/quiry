-- FAQ 선택을 고객 질문 1건(contact)과 자동응답 1건(bot)으로 나눠 저장한다.
--   고객 질문: sender_type contact, attachments [{type:faq, q}] (a 없음, 자주 묻는 질문 표시의 표지)
--   자동응답: sender_type bot, sender_account_id 없음, attachments [{type:faq, q, a}]
-- 옛 메시지(contact 한 건에 q 와 a)는 고치지 않는다. 화면이 둘로 나눠 보인다.
-- bot 저장은 알림, 안 읽음 수, 대화 열림 상태, 마지막 메시지 표시를 바꾸지 않는다.
-- 운영 DB 에는 사람이 적용한다. 되돌리기: drop function public.cmd_bot_reply(uuid, uuid, text, jsonb);
--   (bot 메시지가 있으면 먼저 지운다) 그리고 message_attachments_valid 를 20261130010000 정의로 다시 만든다.

-- faq 의 a 는 선택이다(고객 질문 쪽에는 없다). 있으면 문자열이어야 한다
create or replace function public.message_attachments_valid(a jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(a) = 'array' and jsonb_array_length(a) <= 20 and not exists (
    select 1 from jsonb_array_elements(a) e
    where not coalesce(jsonb_typeof(e) = 'object' and case e->>'type'
      when 'faq' then jsonb_typeof(e->'q') = 'string' and (e->'a' is null or jsonb_typeof(e->'a') = 'string')
      when 'link' then jsonb_typeof(e->'url') = 'string'
      when 'image' then jsonb_typeof(e->'path') = 'string' and jsonb_typeof(e->'name') = 'string' and jsonb_typeof(e->'size') = 'number'
      when 'file' then jsonb_typeof(e->'path') = 'string' and jsonb_typeof(e->'name') = 'string' and jsonb_typeof(e->'size') = 'number'
      else false end, false))
$$;

-- sender_type 제약이 있으면 bot 을 허용하게 다시 만든다(제약 이름을 몰라 sender_type 만 거는 check 를 찾아 지운다)
do $$
declare r record;
begin
  for r in select conname from pg_constraint
    where conrelid = 'public.messages'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%sender_type%'
      and pg_get_constraintdef(oid) not ilike '%sender_account_id%' and pg_get_constraintdef(oid) not ilike '%sender_contact_id%'
  loop
    execute format('alter table public.messages drop constraint %I', r.conname);
  end loop;
  alter table public.messages add constraint messages_sender_type_check
    check (sender_type in ('contact', 'operator', 'bot', 'system'));
end $$;

create or replace function public.cmd_bot_reply(p_device uuid, p_conversation uuid, p_body text, p_attachments jsonb default '[]'::jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare d devices; c conversations; m messages;
begin
  select * into d from devices where id = p_device;
  if d.id is null then raise exception 'device_not_found'; end if;
  select * into c from conversations where id = p_conversation;
  if c.id is null or c.contact_id <> d.contact_id then raise exception 'conversation_not_found'; end if;

  insert into messages (workspace_id, conversation_id, sender_type, kind, body, attachments)
  values (c.workspace_id, c.id, 'bot', 'message', p_body, p_attachments) returning * into m;

  perform emit_event(c.workspace_id, 'message.created', 'conversation', c.id,
    jsonb_build_object('type','system'),
    jsonb_build_object('conversation_id', c.id, 'contact_id', c.contact_id, 'message_id', m.id, 'sender_type', 'bot',
      'kind', 'message', 'preview', preview(p_body), 'created_at', m.created_at));
  return jsonb_build_object('conversation_id', c.id, 'message_id', m.id);
end $function$;

revoke all on function public.cmd_bot_reply(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_bot_reply(uuid, uuid, text, jsonb) to service_role;
notify pgrst, 'reload schema';
