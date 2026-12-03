-- 설문 연락처 인증, 한 사람당 하나, 임시저장. 운영 DB 에는 사람이 적용한다.
-- 한 사람 = 인증한 연락처(인증하면 고객이 합쳐지므로 contact_id 하나). 제출 명령이 안에서 한 번 더 막아 동시 제출도 걸러낸다.
-- 임시저장은 form_responses 의 draft 행 하나(설문 x 고객)이고 제출하면 지운다.

create unique index if not exists form_responses_draft_uniq on public.form_responses (form_id, contact_id) where draft and contact_id is not null;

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
    jsonb_build_object('conversation_id', c.id, 'contact_id', d.contact_id, 'widget_id', f.widget_id, 'form_id', f.id));
  perform emit_event(d.workspace_id, 'message.created', 'conversation', c.id,
    jsonb_build_object('type','contact','id',d.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', d.contact_id, 'message_id', m.id, 'sender_type', 'contact',
      'kind', 'message', 'preview', preview(m.body), 'created_at', m.created_at, 'form_id', f.id));
  return jsonb_build_object('response_id', r.id, 'conversation_id', c.id, 'message_id', m.id);
end $function$;
