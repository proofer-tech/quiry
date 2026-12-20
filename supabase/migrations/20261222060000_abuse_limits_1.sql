-- 남용 상한 1(설계/크레딧과-플랜.md 11절, 티켓 96bcc880). 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261222040000_credit_deduct_points.sql.
-- (1) 링크 클릭: 같은 IP 같은 링크는 10분에 1번만 센다(봇 UA 제외는 서버 link-click.ts).
-- (2) 위젯 새 대화: 같은 고객 1시간 5건 넘게, 같은 IP 한 워크스페이스 1시간 20건 넘게 열면 스팸 의심 표시를 달고 차감을 보류한다.
--     spam_state: null(정상 취급) | suspected(스팸 의심) | spam(운영자가 스팸 처리) | normal(운영자가 정상 처리)
--     deduct_state 에 held(보류)를 더한다. 스팸 처리하면 none(차감 안 함), 정상 처리하면 그때 빼고, 표시 없이 7일이 지나면 none.
-- IP 원문은 저장하지 않는다. ip_key 는 날짜와 솔트를 섞은 IP 해시다(서버가 만든다).

alter table public.link_clicks add column if not exists ip_key text;
create index if not exists link_clicks_dedupe on public.link_clicks (link_id, ip_key, at desc) where ip_key is not null;

alter table public.conversations add column if not exists ip_key text;
alter table public.conversations add column if not exists spam_state text;
alter table public.conversations add column if not exists spam_flagged_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'conversations_spam_state_check') then
    alter table public.conversations add constraint conversations_spam_state_check check (spam_state in ('suspected', 'spam', 'normal'));
  end if;
  alter table public.conversations drop constraint if exists conversations_deduct_state_check;
  alter table public.conversations add constraint conversations_deduct_state_check check (deduct_state in ('none', 'paid', 'pending', 'held'));
end $$;
create index if not exists conversations_abuse_contact on public.conversations (contact_id, created_at desc);
create index if not exists conversations_abuse_ip on public.conversations (workspace_id, ip_key, created_at desc) where ip_key is not null;
create index if not exists conversations_held on public.conversations (spam_flagged_at) where deduct_state = 'held';

-- (1) 클릭 한 건: 같은 링크에 같은 ip_key 로 10분 안에 이미 센 클릭이 있으면 쓰지 않는다
create or replace function public.cmd_link_click(p_link uuid, p_id text, p_row jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_ip text := nullif(p_row->>'ip_key', '');
begin
  select workspace_id into v_ws from links where id = p_link and deleted_at is null and status = 'active';
  if v_ws is null then return; end if;
  if v_ip is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_link::text || v_ip, 0));
    if exists (select 1 from link_clicks where link_id = p_link and ip_key = v_ip and at > now() - interval '10 minutes') then return; end if;
  end if;
  insert into link_clicks (id, link_id, workspace_id, utm, click_ids, referrer_domain, device, os, browser, country, region, qr, visitor, ip_key, direct)
  values (p_id, p_link, v_ws, coalesce(p_row->'utm', '{}'), coalesce(p_row->'click_ids', '{}'), p_row->>'referrer_domain',
    p_row->>'device', p_row->>'os', p_row->>'browser', p_row->>'country', p_row->>'region', coalesce((p_row->>'qr')::boolean, false), p_row->>'visitor', v_ip, coalesce((p_row->>'direct')::boolean, false));
  perform emit_event(v_ws, 'link.clicked', 'link', p_link, jsonb_build_object('type', 'system'),
    jsonb_build_object('link_id', p_link, 'click_id', p_id, 'qr', coalesce((p_row->>'qr')::boolean, false), 'visibility', 'internal'));
end $$;
revoke all on function public.cmd_link_click(uuid, text, jsonb) from public, anon, authenticated;

-- (2) 위젯 새 대화: ip_key 를 받아 대화에 남긴다(8번째 인자, 기본 null). 옛 7개 인자 함수는 지운다(호출이 모호해지지 않게)
drop function if exists public.cmd_contact_send(uuid, uuid, uuid, text, text, text, jsonb);
create or replace function public.cmd_contact_send(p_device uuid, p_widget uuid, p_conversation uuid, p_body text, p_spot text, p_page_url text,
  p_attachments jsonb default '[]'::jsonb, p_ip_key text default null)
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
    insert into conversations (workspace_id, widget_id, contact_id, spot, page_url, ip_key)
    values (d.workspace_id, p_widget, d.contact_id, left(p_spot, 60), left(p_page_url, 500), nullif(left(p_ip_key, 64), '')) returning * into c;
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
revoke all on function public.cmd_contact_send(uuid, uuid, uuid, text, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.cmd_contact_send(uuid, uuid, uuid, text, text, text, jsonb, text) to service_role;

-- 대화 시작 차감: 상한을 넘은 대화는 스팸 의심 표시와 함께 held(차감 보류)로 받는다
create or replace function public.credit_on_message() returns trigger language plpgsql security definer set search_path = public as $$
declare c record; v_n int; v_over boolean; v_st text;
begin
  if new.kind <> 'message' or new.sender_type <> 'contact' then return new; end if;
  select id, workspace_id, contact_id, form_id, source, import_id, ip_key into c from conversations where id = new.conversation_id;
  if not found or c.source <> 'quiry' or c.import_id is not null then return new; end if;
  select count(*) into v_n from messages where conversation_id = c.id and kind = 'message' and sender_type = 'contact' and id <> new.id;
  if v_n <> (case when c.form_id is null then 0 else 1 end) then return new; end if;
  -- 설문 대화(form_id 있음)는 설문 응답 쪽 상한이라 여기서 세지 않는다. 이 대화도 개수에 들어간다
  v_over := c.form_id is null and (
    (select count(*) from conversations x where x.contact_id = c.contact_id and x.form_id is null and x.created_at > now() - interval '1 hour') > 5
    or (c.ip_key is not null and (select count(*) from conversations x where x.workspace_id = c.workspace_id and x.ip_key = c.ip_key and x.form_id is null and x.created_at > now() - interval '1 hour') > 20));
  if v_over then
    update conversations set deduct_state = 'held', spam_state = 'suspected', spam_flagged_at = now() where id = c.id and deduct_state is null;
  else
    v_st := credit_deduct(c.workspace_id, 'conversation', 'conversation', c.id::text);
    update conversations set deduct_state = v_st, locked_at = case when v_st = 'pending' then clock_timestamp() end where id = c.id and deduct_state is null;
  end if;
  return new;
end $$;

-- 운영자 처리: 스팸이면 차감하지 않고(none), 정상이면 그때 뺀다(paid 또는 pending). 보류 중인 대화에만 적용한다
create or replace function public.credit_on_spam_state() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.deduct_state is distinct from 'held' then return new; end if;
  if new.spam_state = 'spam' then
    new.deduct_state := 'none';
  elsif new.spam_state = 'normal' then
    new.deduct_state := credit_deduct(new.workspace_id, 'conversation', 'conversation', new.id::text);
    if new.deduct_state = 'pending' then new.locked_at := clock_timestamp(); end if; -- 크레딧이 모자라면 받아 두고 잠근다(20261222050000)
  end if;
  return new;
end $$;
drop trigger if exists conversations_spam_credit on public.conversations;
create trigger conversations_spam_credit before update of spam_state on public.conversations
  for each row when (new.spam_state is distinct from old.spam_state) execute function public.credit_on_spam_state();

-- 표시 없이 7일이 지난 보류는 차감하지 않는다(spam_state 는 suspected 로 남겨 기록한다). 1시간마다
create or replace function public.credit_release_held(p_now timestamptz default now()) returns int language sql security definer set search_path = public as $$
  with r as (update conversations set deduct_state = 'none' where deduct_state = 'held' and spam_flagged_at <= p_now - interval '7 days' returning 1)
  select count(*)::int from r $$;
revoke all on function public.credit_release_held(timestamptz) from public, anon, authenticated;
grant execute on function public.credit_release_held(timestamptz) to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'credit_release_held';
    perform cron.schedule('credit_release_held', '7 * * * *', 'select public.credit_release_held()');
  end if;
end $$;

-- 보정: 0597da23 이 기능 키를 link_no_interstitial 로 바꿨는데 1분 잡이 옛 키를 봤다. 판정을 links 와 플랜 조회에서 클릭 행의 direct(앱이 기록)로 옮겨 키 이름에 기대지 않는다(티켓 1c6fe129)
create or replace function public.credit_link_clicks(p_limit int default 20000)
returns table (ws uuid, n int, st text) language plpgsql security definer set search_path = public as $$
declare w uuid; v_ids text[]; v_state text;
begin
  for w in select distinct lc.workspace_id from link_clicks lc where lc.deduct_state is null loop
    update link_clicks lc set deduct_state = 'none'
      where lc.workspace_id = w and lc.deduct_state is null and not lc.direct; -- direct 는 앱이 클릭 때 정한다(3초 화면을 거쳤거나 크레딧이 0 이면 false)
    select array_agg(x.id order by x.id) into v_ids from (
      select lc.id from link_clicks lc where lc.workspace_id = w and lc.deduct_state is null order by lc.id limit p_limit for update skip locked) x;
    if v_ids is null then continue; end if;
    v_state := credit_deduct(w, 'link_click', 'link_click_batch', v_ids[1], cardinality(v_ids));
    update link_clicks lc set deduct_state = v_state where lc.id = any (v_ids);
    ws := w; n := cardinality(v_ids); st := v_state;
    return next;
  end loop;
end $$;
revoke all on function public.credit_link_clicks(int) from public, anon, authenticated;
grant execute on function public.credit_link_clicks(int) to service_role;
