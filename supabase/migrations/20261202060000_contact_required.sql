-- 새 대화 > 연락처 받기: 이름, 이메일, 휴대폰 칸의 필수 여부. 워크스페이스 기본값과 사이트 덮어쓰기(섹션 contact) 구조는 소개 카드와 같다.
-- 저장 값은 필수 여부만이고, 실제 필수는 서버가 (저장 값 OR 고객 알림 채널 켜짐)으로 계산한다.
create or replace function public.contact_required_valid(v jsonb) returns boolean language sql immutable as $$
  select jsonb_typeof(v) = 'object'
    and (select coalesce(bool_and(k in ('name', 'email', 'phone') and jsonb_typeof(v -> k) = 'boolean'), true) from jsonb_object_keys(v) k)
$$;

alter table public.workspaces add column if not exists contact_required jsonb not null default '{"name":true,"email":false,"phone":false}'::jsonb;
alter table public.workspaces drop constraint if exists workspaces_contact_required_valid;
alter table public.workspaces add constraint workspaces_contact_required_valid check (public.contact_required_valid(contact_required));
alter table public.widgets add column if not exists contact_required jsonb not null default '{"name":true,"email":false,"phone":false}'::jsonb;
alter table public.widgets drop constraint if exists widgets_contact_required_valid;
alter table public.widgets add constraint widgets_contact_required_valid check (public.contact_required_valid(contact_required));

alter table public.widgets drop constraint if exists widgets_overrides_valid;
alter table public.widgets add constraint widgets_overrides_valid
  check (overrides <@ array['responder', 'locale', 'hours', 'privacy', 'color', 'launcher', 'intro', 'faq', 'timing', 'mail', 'contact']::text[]);

comment on column public.workspaces.contact_required is '연락처 카드 칸의 필수 여부 기본값(name, email, phone). 고객 알림을 켠 채널은 서버가 필수로 올린다';
comment on column public.widgets.contact_required is '연락처 카드 칸의 필수 여부(섹션 contact 를 따로 둘 때만 쓴다)';

-- 휴대폰은 문자 발송이 없으므로 알림 대상(notify)으로 두지 않는다. contact.identified 에 저장한 이름(비어 있던 경우)을 더한다.
create or replace function public.cmd_contact_add_identity(p_device uuid, p_kind text, p_value text, p_name text default null, p_via text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d devices; v_owner uuid; v_name text;
begin
  select * into d from devices where id = p_device;
  if d.id is null then raise exception 'device_not_found'; end if;
  if p_name is not null and length(trim(p_name)) > 0 then
    update contacts set name = left(trim(p_name), 100) where id = d.contact_id and name is null returning name into v_name;
  end if;
  select contact_id into v_owner from contact_identities
    where workspace_id = d.workspace_id and kind = p_kind and value = p_value and verified_at is not null;
  insert into contact_identities (workspace_id, contact_id, kind, value, notify) values (d.workspace_id, d.contact_id, p_kind, p_value, p_kind <> 'phone')
    on conflict (workspace_id, kind, value, contact_id) do nothing;
  perform emit_event(d.workspace_id, 'contact.identified', 'contact', d.contact_id, jsonb_build_object('type','contact','id',d.contact_id),
    jsonb_build_object('contact_id', d.contact_id, 'kind', p_kind, 'verified', false, 'via', coalesce(p_via, 'widget'), 'visibility', 'internal')
      || case when v_name is not null then jsonb_build_object('name', v_name) else '{}'::jsonb end);
  return jsonb_build_object('needs_verification', v_owner is not null and v_owner <> d.contact_id, 'already_verified', v_owner = d.contact_id);
end $$;
