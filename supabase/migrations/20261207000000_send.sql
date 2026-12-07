-- quiry 센드(send.quiry.me) 1단계 메일 바탕. 운영 DB 에는 사람이 적용한다(멱등).
-- 센드는 받는 사람을 보낼 때마다 고른다(quiry 고객 조건, 파일, 직접 입력). 구독자 목록은 없다.
-- 수신 거부는 메뉴가 아니라 고객 속성이다: contacts.send_mail_off_at, send_sms_off_at(문의 답변 알림과 별개).
-- 쓰기는 앱 서버(서비스 키)가 cmd_send_* 로만 한다. 이벤트: send.created, send.scheduled, send.canceled, send.sent, contact.send_pref_changed.
-- 되돌리기: drop table public.send_clicks, public.send_recipients, public.sends; 고객 값 컬럼과 workspaces 컬럼은 남겨도 무해하다.

alter table public.workspaces add column if not exists send_enabled boolean not null default false;  -- 연동: 센드 켜짐(기본 꺼짐)
alter table public.workspaces add column if not exists link_enabled boolean not null default true;   -- 연동: 링크 켜짐(기본 켜짐)
alter table public.workspaces add column if not exists send_sender jsonb not null default '{}'::jsonb; -- 보내는 사람 정보 {company, address, contact, from_name, reply_to}

alter table public.contacts add column if not exists send_mail_off_at timestamptz;
alter table public.contacts add column if not exists send_mail_off_via text check (send_mail_off_via in ('link', 'inbox', 'console', 'api', 'widget'));
alter table public.contacts add column if not exists send_sms_off_at timestamptz;
alter table public.contacts add column if not exists send_sms_off_via text check (send_sms_off_via in ('link', 'inbox', 'console', 'api', 'widget', 'ars'));
alter table public.contact_identities add column if not exists bounced_at timestamptz;               -- 반송된 주소: 센드가 자동으로 뺀다

create table if not exists public.sends (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null default 'mail' check (kind in ('mail')),
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sending', 'sent', 'canceled')),
  subject text not null default '' check (char_length(subject) <= 200),
  preheader text not null default '' check (char_length(preheader) <= 200),
  blocks jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array'),
  audience jsonb not null default '{}'::jsonb check (jsonb_typeof(audience) = 'object'),  -- {mode: contacts|file|manual, tag_ids, has_email, emails:[{email,name}]}
  links jsonb not null default '{}'::jsonb,        -- 본문 주소 -> quiry 링크 {url: {hash, link_id}} (링크가 켜져 있을 때만)
  scheduled_at timestamptz,
  started_at timestamptz,
  sent_at timestamptz,
  recipient_count int not null default 0,
  excluded jsonb not null default '{}'::jsonb,     -- {off: 수신 거부로 빠진 수, bounced: 반송으로 빠진 수}
  test_sent_at timestamptz,
  created_by uuid references public.accounts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists sends_ws_idx on public.sends (workspace_id, created_at desc) where deleted_at is null;
create index if not exists sends_due_idx on public.sends (scheduled_at) where status = 'scheduled';

create table if not exists public.send_recipients (
  id text primary key check (id ~ '^[A-Za-z0-9]{16,24}$'),                              -- 수신 거부와 답장 주소에 들어가는 값
  send_id uuid not null references public.sends(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  email text not null,
  name text,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'skipped', 'failed')),
  provider_id text,
  error text,
  sent_at timestamptz,
  opened_at timestamptz,
  open_count int not null default 0,
  clicked_at timestamptz,
  click_count int not null default 0,
  replied_at timestamptz,
  conversation_id uuid references public.conversations(id) on delete set null,
  unsub_at timestamptz,
  bounced_at timestamptz
);
create index if not exists send_recipients_send_idx on public.send_recipients (send_id, status);
create index if not exists send_recipients_contact_idx on public.send_recipients (contact_id) where contact_id is not null;
create index if not exists send_recipients_provider_idx on public.send_recipients (provider_id) where provider_id is not null;

create table if not exists public.send_clicks (
  id bigserial primary key,
  send_id uuid not null references public.sends(id) on delete cascade,
  recipient_id text not null references public.send_recipients(id) on delete cascade,
  url text not null,
  at timestamptz not null default now()
);
create index if not exists send_clicks_send_idx on public.send_clicks (send_id);

alter table public.sends enable row level security;
alter table public.send_recipients enable row level security;
alter table public.send_clicks enable row level security;
revoke all on public.sends, public.send_recipients, public.send_clicks from anon, authenticated;

-- 권한 4개(워크스페이스): 보기, 쓰기, 보내기, 광고 문자(2단계). 기존 '전체 권한' 그룹과 토큰에만 새 키를 넣는다(link 권한과 같은 방식)
insert into public.permissions (key, area, description, scope) values
  ('send.read', 'send', '센드 보기', 'workspace'),
  ('send.write', 'send', '센드 작성', 'workspace'),
  ('send.deliver', 'send', '센드 보내기와 예약', 'workspace'),
  ('send.sms.ad', 'send', '광고 문자 보내기', 'workspace')
on conflict (key) do update set area = excluded.area, description = excluded.description, scope = excluded.scope;

insert into public.permission_group_items (group_id, permission_key)
select g.id, f.key
from public.permission_groups g
cross join (select key from public.permissions where key like 'send.%') f
where not exists (
  select 1 from public.permissions p
  where p.key not like 'send.%'
    and not exists (select 1 from public.permission_group_items i where i.group_id = g.id and i.permission_key = p.key))
on conflict do nothing;

do $$
declare t text;
begin
  foreach t in array array['api_tokens', 'oauth_tokens'] loop
    execute format($f$
      update public.%I set permission_keys = (select array_agg(distinct x) from unnest(permission_keys || array['send.read','send.write','send.deliver','send.sms.ad']) x)
      where permission_keys is not null and not exists (select 1 from public.permissions p where p.key not like 'send.%%' and not (p.key = any (permission_keys)))
    $f$, t);
  end loop;
end $$;

-- 만들기
create or replace function public.cmd_send_create(p_ws uuid, p_actor jsonb, p_subject text default '', p_blocks jsonb default '[]', p_from uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_src sends;
begin
  if p_from is not null then
    select * into v_src from sends where id = p_from and workspace_id = p_ws and deleted_at is null;
    if not found then raise exception 'send_not_found' using errcode = 'P0002'; end if;
  end if;
  insert into sends (workspace_id, subject, preheader, blocks, audience, created_by)
  values (p_ws, left(coalesce(nullif(p_subject, ''), v_src.subject, ''), 200), coalesce(v_src.preheader, ''),
    case when p_from is not null then v_src.blocks else coalesce(p_blocks, '[]') end, coalesce(v_src.audience, '{}'),
    case when p_actor->>'type' = 'operator' then (p_actor->>'id')::uuid end)
  returning id into v_id;
  perform emit_event(p_ws, 'send.created', 'send', v_id, p_actor, jsonb_build_object('send_id', v_id, 'kind', 'mail', 'copied_from', p_from));
  return v_id;
end $$;

-- 고치기: 임시 저장 상태에서만(예약한 발송은 취소해서 임시 저장으로 돌린 뒤 고친다). p_patch 에 있는 키만 바꾼다(subject, preheader, blocks, audience)
create or replace function public.cmd_send_update(p_ws uuid, p_id uuid, p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v sends;
begin
  select * into v from sends where id = p_id and workspace_id = p_ws and deleted_at is null for update;
  if not found then raise exception 'send_not_found' using errcode = 'P0002'; end if;
  if v.status <> 'draft' then raise exception 'send_not_draft' using errcode = 'P0001'; end if;
  update sends set
    subject = left(coalesce(p_patch->>'subject', subject), 200),
    preheader = left(coalesce(p_patch->>'preheader', preheader), 200),
    blocks = coalesce(p_patch->'blocks', blocks),
    audience = coalesce(p_patch->'audience', audience),
    updated_at = now()
  where id = p_id;
end $$;

create or replace function public.cmd_send_delete(p_ws uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update sends set deleted_at = now() where id = p_id and workspace_id = p_ws and status = 'draft' and deleted_at is null;
  if not found then raise exception 'send_not_found' using errcode = 'P0002'; end if;
end $$;

-- 보내기 확정: 받는 사람 목록을 넣고 지금(p_at 이 null) 또는 예약으로 상태를 바꾼다.
-- p_items: [{id(토큰), contact_id, email, name}], p_excluded: {off, bounced}, p_links: 본문 주소 -> quiry 링크
create or replace function public.cmd_send_schedule(p_ws uuid, p_actor jsonb, p_id uuid, p_at timestamptz, p_items jsonb, p_excluded jsonb, p_links jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v sends; n int;
begin
  select * into v from sends where id = p_id and workspace_id = p_ws and deleted_at is null for update;
  if not found then raise exception 'send_not_found' using errcode = 'P0002'; end if;
  if v.status <> 'draft' then raise exception 'send_not_draft' using errcode = 'P0001'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'send_no_recipients' using errcode = 'P0001'; end if;
  if (select send_enabled from workspaces where id = p_ws) is not true then raise exception 'send_disabled' using errcode = 'P0001'; end if;
  delete from send_recipients where send_id = p_id;
  insert into send_recipients (id, send_id, workspace_id, contact_id, email, name)
  select i->>'id', p_id, p_ws, nullif(i->>'contact_id', '')::uuid, i->>'email', nullif(i->>'name', '')
  from jsonb_array_elements(p_items) i;
  get diagnostics n = row_count;
  update sends set status = 'scheduled', scheduled_at = coalesce(p_at, now()), recipient_count = n, excluded = coalesce(p_excluded, '{}'),
    links = coalesce(p_links, '{}'), updated_at = now()
  where id = p_id;
  perform emit_event(p_ws, 'send.scheduled', 'send', p_id, p_actor,
    jsonb_build_object('send_id', p_id, 'kind', 'mail', 'subject', v.subject, 'scheduled_at', coalesce(p_at, now()), 'recipient_count', n, 'excluded', coalesce(p_excluded, '{}')));
  return jsonb_build_object('recipient_count', n, 'scheduled_at', coalesce(p_at, now()));
end $$;

-- 예약 취소: 아직 나가지 않은 예약을 임시 저장으로 돌린다(받는 사람 목록은 지운다)
create or replace function public.cmd_send_cancel(p_ws uuid, p_actor jsonb, p_id uuid, p_reason text default 'operator')
returns void language plpgsql security definer set search_path = public as $$
declare v sends;
begin
  select * into v from sends where id = p_id and workspace_id = p_ws and deleted_at is null for update;
  if not found then raise exception 'send_not_found' using errcode = 'P0002'; end if;
  if v.status <> 'scheduled' then raise exception 'send_not_scheduled' using errcode = 'P0001'; end if;
  delete from send_recipients where send_id = p_id;
  update sends set status = 'draft', scheduled_at = null, recipient_count = 0, excluded = '{}', updated_at = now() where id = p_id;
  perform emit_event(p_ws, 'send.canceled', 'send', p_id, p_actor, jsonb_build_object('send_id', p_id, 'kind', 'mail', 'subject', v.subject, 'reason', p_reason));
end $$;

-- 센드를 끌 때: 예약된 발송을 모두 취소한다. 취소한 건수를 돌려준다. 보낸 기록과 받기 값은 지우지 않는다
create or replace function public.cmd_send_cancel_all(p_ws uuid, p_actor jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from sends where workspace_id = p_ws and status = 'scheduled' and deleted_at is null loop
    perform cmd_send_cancel(p_ws, p_actor, r.id, 'disabled');
    n := n + 1;
  end loop;
  return n;
end $$;

-- 보내기 시작: 예약 시각이 됐으면 sending 으로 바꾼다(한 번만 성공한다). 돌려주는 값이 true 면 이 호출이 시작을 맡는다
create or replace function public.cmd_send_begin(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update sends set status = 'sending', started_at = coalesce(started_at, now())
  where id = p_id and status in ('scheduled', 'sending') and deleted_at is null and scheduled_at <= now()
    and (select send_enabled from workspaces w where w.id = sends.workspace_id);
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- 보내기 끝: 남은 받는 사람이 없으면 sent 로 닫고 send.sent 이벤트를 한 번 남긴다
create or replace function public.cmd_send_finish(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v sends; n int; r jsonb;
begin
  select * into v from sends where id = p_id for update;
  if not found or v.status <> 'sending' then return false; end if;
  if exists (select 1 from send_recipients where send_id = p_id and status in ('queued', 'sending')) then return false; end if;
  select count(*) into n from send_recipients where send_id = p_id and status = 'sent';
  update sends set status = 'sent', sent_at = now(), recipient_count = n where id = p_id;
  perform emit_event(v.workspace_id, 'send.sent', 'send', p_id, jsonb_build_object('type', 'system'),
    jsonb_build_object('send_id', p_id, 'kind', 'mail', 'subject', v.subject, 'sent', n,
      'skipped', (select count(*) from send_recipients where send_id = p_id and status = 'skipped'),
      'failed', (select count(*) from send_recipients where send_id = p_id and status = 'failed')));
  return true;
end $$;

-- 고객 받기 값(메일, 문자). 값이 안 바뀌면 아무것도 하지 않는다. 이벤트 contact.send_pref_changed
create or replace function public.cmd_send_pref(p_ws uuid, p_actor jsonb, p_contact uuid, p_channel text, p_off boolean, p_via text)
returns boolean language plpgsql security definer set search_path = public as $$
declare c contacts; v_was boolean;
begin
  if p_channel not in ('mail', 'sms') then raise exception 'send_channel' using errcode = 'P0001'; end if;
  select * into c from contacts where id = p_contact and workspace_id = p_ws and merged_into is null for update;
  if not found then raise exception 'contact_not_found' using errcode = 'P0002'; end if;
  v_was := case p_channel when 'mail' then c.send_mail_off_at is not null else c.send_sms_off_at is not null end;
  if v_was = p_off then return false; end if;
  if p_channel = 'mail' then
    update contacts set send_mail_off_at = case when p_off then now() end, send_mail_off_via = case when p_off then p_via end where id = c.id;
  else
    update contacts set send_sms_off_at = case when p_off then now() end, send_sms_off_via = case when p_off then p_via end where id = c.id;
  end if;
  perform emit_event(p_ws, 'contact.send_pref_changed', 'contact', c.id, p_actor,
    jsonb_build_object('contact_id', c.id, 'channel', p_channel, 'off', p_off, 'via', p_via));
  return true;
end $$;

-- 메일의 수신 거부 링크(로그인 없음): 받는 사람 토큰으로 고객의 메일 받기를 끄거나(p_off) 다시 켠다
create or replace function public.cmd_send_unsub(p_recipient text, p_off boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r send_recipients; s sends;
begin
  select * into r from send_recipients where id = p_recipient;
  if not found then raise exception 'recipient_not_found' using errcode = 'P0002'; end if;
  select * into s from sends where id = r.send_id;
  update send_recipients set unsub_at = case when p_off then coalesce(unsub_at, now()) end where id = r.id;
  if r.contact_id is not null then
    perform cmd_send_pref(r.workspace_id, jsonb_build_object('type', 'contact', 'id', r.contact_id), r.contact_id, 'mail', p_off, 'link');
  end if;
  return jsonb_build_object('workspace_id', r.workspace_id, 'email', r.email, 'off', p_off);
end $$;

-- 파일과 직접 입력으로 넣은 주소를 고객으로 남긴다. 이미 있는 주소는 그 고객을 쓴다. p_items: [{email, name}] -> [{email, contact_id, created}]
create or replace function public.cmd_send_contacts_ensure(p_ws uuid, p_actor jsonb, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare i jsonb; v_email text; v_cid uuid; v_out jsonb := '[]'; v_new boolean;
begin
  for i in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    v_email := lower(btrim(i->>'email'));
    if v_email is null or v_email = '' then continue; end if;
    select ci.contact_id into v_cid from contact_identities ci join contacts c on c.id = ci.contact_id
      where ci.workspace_id = p_ws and ci.kind = 'email' and lower(ci.value) = v_email and c.merged_into is null
      order by (ci.verified_at is not null) desc, ci.id limit 1;
    v_new := false;
    if v_cid is null then
      insert into contacts (workspace_id, name) values (p_ws, nullif(left(btrim(coalesce(i->>'name', '')), 100), '')) returning id into v_cid;
      insert into contact_identities (workspace_id, contact_id, kind, value) values (p_ws, v_cid, 'email', v_email) on conflict do nothing;
      v_new := true;
      perform emit_event(p_ws, 'contact.created', 'contact', v_cid, p_actor, jsonb_build_object('contact_id', v_cid, 'via', 'send', 'visibility', 'internal'));
    end if;
    v_out := v_out || jsonb_build_object('email', v_email, 'contact_id', v_cid, 'created', v_new);
  end loop;
  return v_out;
end $$;

-- 보낸 메일의 반응(Resend 웹훅): kind = delivered | opened | clicked | bounced | complained. 열람과 클릭은 사건마다 하나씩 센다
create or replace function public.cmd_send_track(p_provider text, p_kind text, p_at timestamptz, p_url text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r send_recipients;
begin
  select * into r from send_recipients where provider_id = p_provider;
  if not found then return; end if;
  if p_kind = 'opened' then
    update send_recipients set opened_at = coalesce(opened_at, p_at), open_count = open_count + 1 where id = r.id;
  elsif p_kind = 'clicked' then
    update send_recipients set clicked_at = coalesce(clicked_at, p_at), click_count = click_count + 1, opened_at = coalesce(opened_at, p_at) where id = r.id;
    if p_url is not null then insert into send_clicks (send_id, recipient_id, url, at) values (r.send_id, r.id, left(p_url, 2000), p_at); end if;
  elsif p_kind = 'bounced' then
    update send_recipients set bounced_at = coalesce(bounced_at, p_at) where id = r.id;
    update contact_identities set bounced_at = coalesce(bounced_at, p_at) where workspace_id = r.workspace_id and kind = 'email' and lower(value) = lower(r.email);
  elsif p_kind = 'complained' then
    update send_recipients set unsub_at = coalesce(unsub_at, p_at) where id = r.id;
    if r.contact_id is not null then
      perform cmd_send_pref(r.workspace_id, jsonb_build_object('type', 'system'), r.contact_id, 'mail', true, 'link');
    end if;
  end if;
end $$;

-- 받는 사람의 답장: 받은 문의 대화가 된다. 같은 발송에서 이미 답장한 사람은 그 대화에 이어 붙인다
create or replace function public.cmd_send_reply(p_recipient text, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r send_recipients; c conversations; m messages; v_widget uuid; v_conv uuid; s sends;
begin
  select * into r from send_recipients where id = p_recipient;
  if not found or r.contact_id is null then raise exception 'recipient_not_found' using errcode = 'P0002'; end if;
  select * into s from sends where id = r.send_id;
  v_conv := r.conversation_id;
  if v_conv is not null then
    select * into c from conversations where id = v_conv;
  end if;
  if c.id is null then
    select id into v_widget from widgets where workspace_id = r.workspace_id
      order by (coalesce(show_in_app, false) and page_slug is not null) desc, created_at, id limit 1;
    insert into conversations (workspace_id, widget_id, contact_id) values (r.workspace_id, v_widget, r.contact_id) returning * into c;
    perform emit_event(r.workspace_id, 'conversation.opened', 'conversation', c.id, jsonb_build_object('type', 'contact', 'id', r.contact_id),
      jsonb_build_object('conversation_id', c.id, 'contact_id', r.contact_id, 'widget_id', v_widget, 'started_via', 'send', 'send_id', r.send_id));
  end if;
  insert into messages (workspace_id, conversation_id, sender_type, sender_contact_id, body)
  values (r.workspace_id, c.id, 'contact', r.contact_id, left(coalesce(nullif(btrim(p_body), ''), s.subject), 8000)) returning * into m;
  update conversations set last_message_at = m.created_at, last_message_preview = preview(m.body), last_message_sender = 'contact',
    operator_unread_count = operator_unread_count + 1, status = 'open' where id = c.id;
  update send_recipients set replied_at = coalesce(replied_at, now()), conversation_id = c.id where id = r.id;
  perform emit_event(r.workspace_id, 'message.created', 'conversation', c.id, jsonb_build_object('type', 'contact', 'id', r.contact_id),
    jsonb_build_object('conversation_id', c.id, 'contact_id', r.contact_id, 'message_id', m.id, 'sender_type', 'contact', 'kind', 'message',
      'preview', preview(m.body), 'created_at', m.created_at, 'send_id', r.send_id));
  return jsonb_build_object('conversation_id', c.id, 'message_id', m.id);
end $$;


-- 보내기 작업이 받는 사람 한 명을 맡는다(대기 -> 보내는 중). 이미 맡은 사람이면 false 라서 같은 메일이 두 번 나가지 않는다
create or replace function public.cmd_send_claim(p_recipient text)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update send_recipients set status = 'sending' where id = p_recipient and status = 'queued';
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- 한 명의 결과: sent(provider 메일 id 포함), skipped(보내기 직전에 받기를 껐거나 반송), failed(오류 문구 포함)
create or replace function public.cmd_send_mark(p_recipient text, p_status text, p_provider text default null, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('sent', 'skipped', 'failed') then raise exception 'send_status' using errcode = 'P0001'; end if;
  update send_recipients set status = p_status, provider_id = coalesce(p_provider, provider_id), error = left(p_error, 300),
    sent_at = case when p_status = 'sent' then now() else sent_at end
  where id = p_recipient and status in ('queued', 'sending');
end $$;

-- 테스트 발송 기록
create or replace function public.cmd_send_test_sent(p_ws uuid, p_id uuid)
returns void language sql security definer set search_path = public as $$
  update sends set test_sent_at = now() where id = p_id and workspace_id = p_ws and deleted_at is null;
$$;

-- 연동에서 센드와 링크를 켜고 끈다. 끌 때 예약된 발송은 호출하는 쪽이 cmd_send_cancel_all 로 먼저 취소한다
create or replace function public.cmd_send_set_enabled(p_ws uuid, p_actor jsonb, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v boolean;
begin
  select send_enabled into v from workspaces where id = p_ws for update;
  if not found then raise exception 'workspace_not_found' using errcode = 'P0002'; end if;
  if v = p_on then return; end if;
  update workspaces set send_enabled = p_on where id = p_ws;
  perform emit_event(p_ws, 'integration.changed', 'workspace', p_ws, p_actor, jsonb_build_object('service', 'send', 'on', p_on, 'visibility', 'internal'));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'cmd_send_create(uuid, jsonb, text, jsonb, uuid)', 'cmd_send_update(uuid, uuid, jsonb)', 'cmd_send_delete(uuid, uuid)',
    'cmd_send_schedule(uuid, jsonb, uuid, timestamptz, jsonb, jsonb, jsonb)', 'cmd_send_cancel(uuid, jsonb, uuid, text)', 'cmd_send_cancel_all(uuid, jsonb)',
    'cmd_send_begin(uuid)', 'cmd_send_finish(uuid)', 'cmd_send_pref(uuid, jsonb, uuid, text, boolean, text)', 'cmd_send_unsub(text, boolean)',
    'cmd_send_contacts_ensure(uuid, jsonb, jsonb)', 'cmd_send_track(text, text, timestamptz, text)', 'cmd_send_reply(text, text)',
    'cmd_send_claim(text)', 'cmd_send_mark(text, text, text, text)', 'cmd_send_test_sent(uuid, uuid)', 'cmd_send_set_enabled(uuid, jsonb, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
