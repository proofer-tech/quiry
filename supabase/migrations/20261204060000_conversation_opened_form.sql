-- conversation.opened payload 에 started_via, form_id, response_id 를 더한다. 설문 제출만의 이벤트 이름은 두지 않는다.
-- 일반 채팅과 가져오기는 emit 쪽을 고치지 않고 events 삽입 직전 트리거가 started_via(chat, import)를 채우고 form_id, response_id 는 null 로 둔다.
-- 운영 DB 에는 사람이 적용한다.

create or replace function public.cmd_form_submit(p_device uuid, p_form uuid, p_answers jsonb, p_body text, p_page_url text,
  p_verified boolean default false, p_ip_hash text default null)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare d devices; f forms; c conversations; m messages; r form_responses;
begin
  select * into d from devices where id = p_device;
  if d.id is null then raise exception 'device_not_found'; end if;
  select * into f from forms where id = p_form and workspace_id = d.workspace_id;
  if f.id is null then raise exception 'form_not_found'; end if;
  if f.status <> 'open' then raise exception 'form_closed:%', f.status; end if;
  if f.one_per_person then
    perform pg_advisory_xact_lock(hashtext(f.id::text || d.contact_id::text));
    if exists (select 1 from form_responses where form_id = f.id and contact_id = d.contact_id and not draft) then
      raise exception 'already_responded';
    end if;
  end if;

  insert into conversations (workspace_id, widget_id, contact_id, page_url, form_id)
  values (d.workspace_id, f.widget_id, d.contact_id, left(p_page_url, 500), f.id) returning * into c;
  insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, body)
  values (d.workspace_id, c.id, 'contact', d.contact_id, left(coalesce(nullif(p_body, ''), f.title), 8000)) returning * into m;
  update conversations set last_message_at = m.created_at, last_message_preview = preview(m.body), last_message_sender = 'contact',
    operator_unread_count = 1, contact_unread_count = 0, contact_last_read_at = m.created_at, status = 'open'
  where id = c.id;
  delete from form_responses where form_id = f.id and contact_id = d.contact_id and draft;
  insert into form_responses (form_id, workspace_id, widget_id, answers, draft, submitted_at, conversation_id, contact_id, contact_verified, ip_hash, device_id)
  values (f.id, f.workspace_id, f.widget_id, p_answers, false, now(), c.id, case when p_verified then d.contact_id end, p_verified, p_ip_hash, d.id)
  returning * into r;
  update devices set last_active_at = now() where id = d.id;
  update contacts set last_seen_at = now() where id = d.contact_id;

  perform emit_event(d.workspace_id, 'conversation.opened', 'conversation', c.id,
    jsonb_build_object('type','contact','id',d.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', d.contact_id, 'widget_id', f.widget_id, 'started_via', 'form', 'form_id', f.id, 'response_id', r.id));
  perform emit_event(d.workspace_id, 'message.created', 'conversation', c.id,
    jsonb_build_object('type','contact','id',d.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', d.contact_id, 'message_id', m.id, 'sender_type', 'contact',
      'kind', 'message', 'preview', preview(m.body), 'created_at', m.created_at, 'form_id', f.id));
  return jsonb_build_object('response_id', r.id, 'conversation_id', c.id, 'message_id', m.id);
end $function$;

create or replace function public.events_opened_payload() returns trigger language plpgsql as $f$
begin
  new.payload := jsonb_build_object('started_via', case when new.payload ? 'imported' then 'import' else 'chat' end, 'form_id', null, 'response_id', null) || new.payload;
  return new;
end $f$;

drop trigger if exists events_opened_payload_trg on public.events;
create trigger events_opened_payload_trg before insert on public.events
  for each row when (new.type = 'conversation.opened') execute function public.events_opened_payload();
