-- 설문 제출 명령. 응답 1행, 받은 문의 대화 1개(시작점 = 설문 id), 첫 메시지, 새 문의 이벤트를 한 트랜잭션에 만든다.
-- 확인된 고객(회원 ID, 인증한 연락처)이면 p_verified 로 응답에 고객을 잇고, 아니면 응답의 contact_id 를 비운다(기존 고객에 합치지 않는다).
-- 대화의 고객은 항상 제출한 기기의 고객이다. 운영 DB 에는 사람이 적용한다.

alter table public.form_responses add column if not exists ip_hash text;
alter table public.form_responses add column if not exists device_id uuid references public.devices(id) on delete set null;
create index if not exists form_responses_ip_idx on public.form_responses (ip_hash, created_at desc) where ip_hash is not null;
create index if not exists form_responses_device_idx on public.form_responses (device_id, created_at desc) where device_id is not null;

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

  insert into conversations (workspace_id, widget_id, contact_id, page_url, form_id)
  values (d.workspace_id, f.widget_id, d.contact_id, left(p_page_url, 500), f.id) returning * into c;
  insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, body)
  values (d.workspace_id, c.id, 'contact', d.contact_id, left(coalesce(nullif(p_body, ''), f.title), 8000)) returning * into m;
  update conversations set last_message_at = m.created_at, last_message_preview = preview(m.body), last_message_sender = 'contact',
    operator_unread_count = 1, contact_unread_count = 0, contact_last_read_at = m.created_at, status = 'open'
  where id = c.id;
  insert into form_responses (form_id, workspace_id, widget_id, answers, draft, submitted_at, conversation_id, contact_id, contact_verified, ip_hash, device_id)
  values (f.id, f.workspace_id, f.widget_id, p_answers, false, now(), c.id, case when p_verified then d.contact_id end, p_verified, p_ip_hash, d.id)
  returning * into r;
  update devices set last_active_at = now() where id = d.id;
  update contacts set last_seen_at = now() where id = d.contact_id;

  -- 새 문의 알림은 conversation.opened 하나다(설문 제출 알림은 따로 없다). form_id 로 설문별 설정을 판정한다
  perform emit_event(d.workspace_id, 'conversation.opened', 'conversation', c.id,
    jsonb_build_object('type','contact','id',d.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', d.contact_id, 'widget_id', f.widget_id, 'form_id', f.id));
  perform emit_event(d.workspace_id, 'message.created', 'conversation', c.id,
    jsonb_build_object('type','contact','id',d.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', d.contact_id, 'message_id', m.id, 'sender_type', 'contact',
      'kind', 'message', 'preview', preview(m.body), 'created_at', m.created_at, 'form_id', f.id));
  return jsonb_build_object('response_id', r.id, 'conversation_id', c.id, 'message_id', m.id);
end $function$;

revoke all on function public.cmd_form_submit(uuid, uuid, jsonb, text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.cmd_form_submit(uuid, uuid, jsonb, text, text, boolean, text) to service_role;
