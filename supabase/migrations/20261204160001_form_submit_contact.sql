-- 설문 제출이 키 name, email, phone 답을 고객에 반영한다: 이름은 비어 있을 때만 채우고(contact.updated via form),
-- 이메일과 휴대폰은 연락처로 추가한다(이미 있으면 그대로). 새 인자는 모두 기본값이 있어 옛 코드도 그대로 부른다.
-- 운영 DB 에는 사람이 적용한다(scripts/qa-local.sh 로 먼저 시험).

drop function if exists public.cmd_form_submit(uuid, uuid, jsonb, text, text, boolean, text);
create or replace function public.cmd_form_submit(p_device uuid, p_form uuid, p_answers jsonb, p_body text, p_page_url text,
  p_verified boolean default false, p_ip_hash text default null, p_name text default null, p_email text default null, p_phone text default null)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare d devices; f forms; c conversations; m messages; r form_responses; v_fields text[] := '{}'; v_id uuid;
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
  values (d.workspace_id, f.widget_id, d.contact_id, nullif(left(split_part(p_page_url, '#', 1), 500), ''), f.id) returning * into c;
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

  -- 키 name 답: 이름이 비어 있을 때만 채운다(이미 있으면 덮지 않는다)
  if nullif(btrim(p_name), '') is not null then
    update contacts set name = left(btrim(p_name), 100) where id = d.contact_id and coalesce(btrim(name), '') = '' returning id into v_id;
    if v_id is not null then v_fields := array_append(v_fields, 'name'); end if;
  end if;
  -- 키 email, phone 답: 연락처로 더한다(확인 안 됨). 이미 있는 값이면 그대로 둔다
  if nullif(p_email, '') is not null then
    insert into contact_identities (workspace_id, contact_id, kind, value, notify) values (d.workspace_id, d.contact_id, 'email', p_email, true)
    on conflict do nothing returning id into v_id;
    if v_id is not null then v_fields := array_append(v_fields, 'email'); end if;
  end if;
  if nullif(p_phone, '') is not null then
    insert into contact_identities (workspace_id, contact_id, kind, value) values (d.workspace_id, d.contact_id, 'phone', p_phone)
    on conflict do nothing returning id into v_id;
    if v_id is not null then v_fields := array_append(v_fields, 'phone'); end if;
  end if;
  if cardinality(v_fields) > 0 then
    perform emit_event(d.workspace_id, 'contact.updated', 'contact', d.contact_id, jsonb_build_object('type','contact','id',d.contact_id),
      jsonb_build_object('contact_id', d.contact_id, 'fields', to_jsonb(v_fields), 'via', 'form', 'form_id', f.id));
  end if;

  perform emit_event(d.workspace_id, 'conversation.opened', 'conversation', c.id,
    jsonb_build_object('type','contact','id',d.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', d.contact_id, 'widget_id', f.widget_id, 'started_via', 'form', 'form_id', f.id, 'response_id', r.id));
  perform emit_event(d.workspace_id, 'message.created', 'conversation', c.id,
    jsonb_build_object('type','contact','id',d.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', d.contact_id, 'message_id', m.id, 'sender_type', 'contact',
      'kind', 'message', 'preview', preview(m.body), 'created_at', m.created_at, 'form_id', f.id));
  return jsonb_build_object('response_id', r.id, 'conversation_id', c.id, 'message_id', m.id);
end $function$;
revoke all on function public.cmd_form_submit(uuid, uuid, jsonb, text, text, boolean, text, text, text, text) from public, anon, authenticated;
grant execute on function public.cmd_form_submit(uuid, uuid, jsonb, text, text, boolean, text, text, text, text) to service_role;
