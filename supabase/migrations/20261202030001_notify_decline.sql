-- 위젯 대화의 알림 연락처 카드에서 "다음에 할게요"를 누른 일을 서버에 남긴다(세기 위해서. 새로고침과 다른 기기에서도 카드를 다시 띄우지 않는다).
-- contact.identified 이벤트에는 어느 화면에서 남겼는지(via)를 더한다. 개인정보 값은 payload 에 넣지 않는다.
-- 적용 순서: 이 마이그레이션을 코드보다 먼저 운영에 적용한다(코드가 notify_declined_at 을 읽고 새 인자로 함수를 부른다). 이전 코드는 새 인자 없이도 부를 수 있게 기본값을 둔다.

alter table public.conversations add column if not exists notify_declined_at timestamptz;
comment on column public.conversations.notify_declined_at is '고객이 알림 연락처 카드에서 다음에 할게요를 누른 시각. 값이 있으면 위젯이 카드를 그리지 않는다';

-- 값이 비었을 때만 넣고 같은 트랜잭션에서 이벤트를 한 번 남긴다. 이미 값이 있으면 아무것도 하지 않는다.
create or replace function public.cmd_contact_decline_notify(p_device uuid, p_conversation uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d devices; c conversations; v_n int;
begin
  select * into d from devices where id = p_device;
  select * into c from conversations where id = p_conversation;
  if d.id is null or c.id is null or c.contact_id <> d.contact_id then raise exception 'conversation_not_found'; end if;
  update conversations set notify_declined_at = now() where id = c.id and notify_declined_at is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then return; end if;
  perform emit_event(c.workspace_id, 'conversation.notify_declined', 'conversation', c.id, jsonb_build_object('type','contact','id',d.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', c.contact_id, 'visibility', 'internal'));
end $$;
revoke all on function public.cmd_contact_decline_notify(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cmd_contact_decline_notify(uuid, uuid) to service_role;

-- contact.identified 에 via 를 더한다. 인자가 하나 늘어난 새 함수로 바꾼다(옛 모양은 지운다).
drop function if exists public.cmd_contact_add_identity(uuid, text, text, text);
create or replace function public.cmd_contact_add_identity(p_device uuid, p_kind text, p_value text, p_name text default null, p_via text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d devices; v_owner uuid;
begin
  select * into d from devices where id = p_device;
  if d.id is null then raise exception 'device_not_found'; end if;
  if p_name is not null and length(trim(p_name)) > 0 then
    update contacts set name = left(trim(p_name), 100) where id = d.contact_id and name is null;
  end if;
  select contact_id into v_owner from contact_identities
    where workspace_id = d.workspace_id and kind = p_kind and value = p_value and verified_at is not null;
  insert into contact_identities (workspace_id, contact_id, kind, value) values (d.workspace_id, d.contact_id, p_kind, p_value)
    on conflict (workspace_id, kind, value, contact_id) do nothing;
  perform emit_event(d.workspace_id, 'contact.identified', 'contact', d.contact_id, jsonb_build_object('type','contact','id',d.contact_id),
    jsonb_build_object('contact_id', d.contact_id, 'kind', p_kind, 'verified', false, 'via', coalesce(p_via, 'widget'), 'visibility', 'internal'));
  return jsonb_build_object('needs_verification', v_owner is not null and v_owner <> d.contact_id, 'already_verified', v_owner = d.contact_id);
end $$;
revoke all on function public.cmd_contact_add_identity(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.cmd_contact_add_identity(uuid, text, text, text, text) to service_role;

drop function if exists public.cmd_contact_verified(uuid, text, text);
create or replace function public.cmd_contact_verified(p_device uuid, p_kind text, p_value text, p_via text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d devices; v_target uuid; r record; v_merged int := 0;
begin
  select * into d from devices where id = p_device;
  if d.id is null then raise exception 'device_not_found'; end if;
  select contact_id into v_target from contact_identities
    where workspace_id = d.workspace_id and kind = p_kind and value = p_value and verified_at is not null;
  v_target := coalesce(v_target, d.contact_id);
  for r in select distinct ci.contact_id from contact_identities ci join contacts c on c.id = ci.contact_id
           where ci.workspace_id = d.workspace_id and ci.kind = p_kind and ci.value = p_value
             and ci.contact_id <> v_target and c.merged_into is null
           union select d.contact_id where d.contact_id <> v_target loop
    perform merge_contacts_internal(r.contact_id, v_target, jsonb_build_object('type','contact','id',d.contact_id));
    v_merged := v_merged + 1;
  end loop;
  insert into contact_identities (workspace_id, contact_id, kind, value, verified_at)
    values (d.workspace_id, v_target, p_kind, p_value, now())
    on conflict (workspace_id, kind, value, contact_id) do update set verified_at = coalesce(contact_identities.verified_at, now());
  update devices set contact_id = v_target where id = d.id;
  perform emit_event(d.workspace_id, 'contact.identified', 'contact', v_target, jsonb_build_object('type','contact','id',v_target),
    jsonb_build_object('contact_id', v_target, 'kind', p_kind, 'verified', true, 'merged', v_merged, 'via', coalesce(p_via, 'widget'), 'visibility', 'internal'));
  return jsonb_build_object('contact_id', v_target, 'merged', v_merged);
end $$;
revoke all on function public.cmd_contact_verified(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.cmd_contact_verified(uuid, text, text, text) to service_role;
