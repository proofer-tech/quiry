-- 답변 알림 끄기(티켓 20990060). 끄는 단위는 둘이다: 문의 하나(conversation_notify_off), 채널 전체(contact_identities.notify).
-- 적용 순서: 이 마이그레이션을 코드보다 먼저 운영에 적용한다(코드가 새 표와 함수를 부른다).

-- 1) 문의 하나의 답변 알림 끄기. 한 문의에 한 줄이고, 지우면 다시 받는다.
create table if not exists public.conversation_notify_off (
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contact_id uuid not null,
  via text not null check (via in ('mail_link', 'sms_link', 'widget')),
  created_at timestamptz not null default now()
);
create index if not exists conversation_notify_off_contact_idx on public.conversation_notify_off (contact_id);
alter table public.conversation_notify_off enable row level security; -- 정책 없음: 서비스 키로만 읽고 쓴다
comment on table public.conversation_notify_off is '고객이 답변 알림을 끈 문의. 있으면 그 문의의 메일과 문자 알림을 보내지 않는다(답변은 문의에 그대로 남는다)';

-- 2) 알림 메일과 문자의 끄기 주소(/n/<코드>). 코드만 주소에 실리고 값은 이 표에 있다.
create table if not exists public.notify_off_codes (
  code text primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  contact_id uuid not null,
  channel text not null check (channel in ('email', 'sms')),
  expires_at timestamptz not null
);
create index if not exists notify_off_codes_expires_idx on public.notify_off_codes (expires_at);
alter table public.notify_off_codes enable row level security;

-- 3) 채널 전체 끄기의 경로와 시각. notify=false 인 줄에서만 의미가 있다.
alter table public.contact_identities add column if not exists notify_off_at timestamptz;
alter table public.contact_identities add column if not exists notify_off_via text;

-- 문의 하나 끄기. 이미 꺼져 있으면 아무것도 하지 않고 false.
create or replace function public.cmd_conversation_notify_off(p_conversation uuid, p_via text) returns boolean
language plpgsql security definer set search_path = public as $$
declare c conversations; v_n int;
begin
  select * into c from conversations where id = p_conversation;
  if c.id is null then raise exception 'conversation_not_found'; end if;
  insert into conversation_notify_off (conversation_id, workspace_id, contact_id, via) values (c.id, c.workspace_id, c.contact_id, p_via)
    on conflict (conversation_id) do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then return false; end if;
  perform emit_event(c.workspace_id, 'conversation.notify_off', 'conversation', c.id, jsonb_build_object('type','contact','id',c.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', c.contact_id, 'via', p_via, 'visibility', 'internal'));
  return true;
end $$;

-- 문의 하나 다시 받기
create or replace function public.cmd_conversation_notify_on(p_conversation uuid, p_via text) returns boolean
language plpgsql security definer set search_path = public as $$
declare c conversations; v_n int;
begin
  select * into c from conversations where id = p_conversation;
  if c.id is null then raise exception 'conversation_not_found'; end if;
  delete from conversation_notify_off where conversation_id = c.id;
  get diagnostics v_n = row_count;
  if v_n = 0 then return false; end if;
  perform emit_event(c.workspace_id, 'conversation.notify_on', 'conversation', c.id, jsonb_build_object('type','contact','id',c.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', c.contact_id, 'via', p_via, 'visibility', 'internal'));
  return true;
end $$;

-- 채널 전체 끄기와 켜기(p_kind: email 또는 phone). 바뀐 줄이 있을 때만 이벤트를 남긴다.
create or replace function public.cmd_contact_notify_channel(p_contact uuid, p_kind text, p_on boolean, p_via text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_n int;
begin
  if p_kind not in ('email', 'phone') then raise exception 'invalid_kind'; end if;
  select workspace_id into v_ws from contacts where id = p_contact;
  if v_ws is null then raise exception 'contact_not_found'; end if;
  update contact_identities
     set notify = p_on, notify_off_at = case when p_on then null else now() end, notify_off_via = case when p_on then null else p_via end
   where contact_id = p_contact and kind = p_kind and notify is distinct from p_on;
  get diagnostics v_n = row_count;
  if v_n = 0 then return false; end if;
  perform emit_event(v_ws, case when p_on then 'contact.notify_on' else 'contact.notify_off' end, 'contact', p_contact, jsonb_build_object('type','contact','id',p_contact),
    jsonb_build_object('contact_id', p_contact, 'channel', case when p_kind = 'phone' then 'sms' else 'email' end, 'scope', 'all', 'via', p_via, 'visibility', 'internal'));
  return true;
end $$;

revoke all on function public.cmd_conversation_notify_off(uuid, text) from public, anon, authenticated;
revoke all on function public.cmd_conversation_notify_on(uuid, text) from public, anon, authenticated;
revoke all on function public.cmd_contact_notify_channel(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.cmd_conversation_notify_off(uuid, text) to service_role;
grant execute on function public.cmd_conversation_notify_on(uuid, text) to service_role;
grant execute on function public.cmd_contact_notify_channel(uuid, text, boolean, text) to service_role;
