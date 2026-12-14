-- 위반 정지(D41, D14): 최근 30일 신고 3건, 또는 200통 이상 발송에서 신고율 0.3% 이상이면 발송을 정지한다.
-- 운영자가 해제하고(cmd_send_violation_release), 90일 안에 2회 정지되면 workspaces.send_review_at 에 제한 검토 표시를 남긴다.
-- 상태는 cmd_send_status 한곳에서 읽는다. 월 발송 한도(send_month_limit, null 이면 한도 없음)의 80%와 100% 도 여기서 판정한다.
-- 되돌리기: drop table send_suspensions; 두 workspaces 열과 send_recipients.complained_at 을 지우고 cmd_send_track 은 20261213000000 정의로 다시 만든다.
-- 운영 DB 에는 사람이 적용한다(멱등).
alter table public.workspaces add column if not exists send_review_at timestamptz, add column if not exists send_month_limit int check (send_month_limit is null or send_month_limit >= 0);
alter table public.send_recipients add column if not exists complained_at timestamptz;
create index if not exists send_recipients_complained_idx on public.send_recipients (workspace_id, complained_at) where complained_at is not null;

create table if not exists public.send_suspensions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  reason text not null check (reason in ('complaints', 'rate')),
  complaints int not null, sent int not null,
  created_at timestamptz not null default now(),
  released_at timestamptz, released_by jsonb
);
create unique index if not exists send_suspensions_open_idx on public.send_suspensions (workspace_id) where released_at is null;
create index if not exists send_suspensions_ws_idx on public.send_suspensions (workspace_id, created_at desc);
alter table public.send_suspensions enable row level security;

-- 최근 30일 신고 수와 발송 수(캠페인 + 건별). p_since 가 있으면 신고는 그 뒤 것만 센다(해제 뒤 같은 신고로 곧바로 다시 정지하지 않는다)
create or replace function public.send_window(p_ws uuid, p_since timestamptz default null, out complaints int, out sent int)
language sql stable security definer set search_path = public as $$
  select
    (select count(*) from send_recipients where workspace_id = p_ws and complained_at > greatest(now() - interval '30 days', coalesce(p_since, '-infinity')))::int
      + (select count(*) from send_deliveries where workspace_id = p_ws and complained_at > greatest(now() - interval '30 days', coalesce(p_since, '-infinity')))::int,
    (select count(*) from send_recipients where workspace_id = p_ws and status = 'sent' and sent_at >= now() - interval '30 days')::int
      + (select count(*) from send_deliveries where workspace_id = p_ws and status = 'sent' and sent_at >= now() - interval '30 days')::int
$$;

create or replace function public.cmd_send_violation_check(p_ws uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare w record; v_reason text; n int;
begin
  select * into w from send_window(p_ws, (select max(released_at) from send_suspensions where workspace_id = p_ws));
  if w.complaints >= 3 then v_reason := 'complaints';
  elsif w.sent >= 200 and w.complaints::numeric / w.sent >= 0.003 then v_reason := 'rate';
  else return false; end if;
  insert into send_suspensions (workspace_id, reason, complaints, sent) values (p_ws, v_reason, w.complaints, w.sent) on conflict do nothing;
  if not found then return true; end if; -- 이미 정지 중
  update workspaces set send_paused = true, send_pause_reason = 'violation', send_pause_at = now() where id = p_ws and not send_paused;
  select count(*) into n from send_suspensions where workspace_id = p_ws and created_at >= now() - interval '90 days';
  if n >= 2 then update workspaces set send_review_at = coalesce(send_review_at, now()) where id = p_ws; end if;
  perform emit_event(p_ws, 'send.suspended', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('reason', v_reason, 'complaints', w.complaints, 'sent', w.sent));
  return true;
end $$;

create or replace function public.cmd_send_violation_release(p_ws uuid, p_actor jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare k int;
begin
  update send_suspensions set released_at = now(), released_by = p_actor where workspace_id = p_ws and released_at is null;
  get diagnostics k = row_count;
  if k = 0 then return false; end if;
  update workspaces set send_paused = false, send_pause_reason = null, send_pause_at = null where id = p_ws and send_pause_reason = 'violation';
  perform emit_event(p_ws, 'send.suspension_released', 'workspace', p_ws, p_actor, '{}'::jsonb);
  return true;
end $$;

-- 상태를 한곳에서 읽는다. state 는 가장 앞선 하나(violation > ses > domain > limit_100 > warning > limit_80 > ok), flags 는 해당하는 전부.
-- 경고: 30일 신고 2건, 또는 200통 이상에서 신고율 0.1% 이상. 정지 중이면 경고는 붙이지 않는다.
create or replace function public.cmd_send_status(p_ws uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w workspaces; sp send_suspensions; win record; used int; v_flags text[] := '{}'; v_state text; v_pct int;
begin
  select * into w from workspaces where id = p_ws;
  if not found then return null; end if;
  select * into win from send_window(p_ws);
  select * into sp from send_suspensions where workspace_id = p_ws and released_at is null;
  if found then v_flags := array_append(v_flags, 'violation'); end if;
  if w.send_paused and w.send_pause_reason is distinct from 'violation' then
    v_flags := array_append(v_flags, case when w.send_pause_reason = 'domain_unverified' then 'domain' else 'ses' end);
  end if;
  if w.send_month_limit is not null and w.send_month_limit > 0 then
    select (select count(*) from send_recipients where workspace_id = p_ws and status = 'sent' and sent_at >= date_trunc('month', now()))
         + (select count(*) from send_deliveries where workspace_id = p_ws and status = 'sent' and sent_at >= date_trunc('month', now())) into used;
    v_pct := used * 100 / w.send_month_limit;
    if v_pct >= 100 then v_flags := array_append(v_flags, 'limit_100'); elsif v_pct >= 80 then v_flags := array_append(v_flags, 'limit_80'); end if;
  end if;
  if not ('violation' = any(v_flags)) and win.complaints > 0 and (win.complaints >= 2 or (win.sent >= 200 and win.complaints::numeric / win.sent >= 0.001)) then v_flags := array_append(v_flags, 'warning'); end if;
  v_state := coalesce((select f from unnest(array['violation','ses','domain','limit_100','warning','limit_80']) f where f = any(v_flags) limit 1), 'ok');
  return jsonb_build_object('state', v_state, 'flags', to_jsonb(v_flags), 'blocked', ('violation' = any(v_flags) or w.send_paused or 'limit_100' = any(v_flags)),
    'reason', sp.reason, 'complaints', win.complaints, 'sent_30d', win.sent, 'suspended_at', sp.created_at,
    'limit', w.send_month_limit, 'used', used, 'review', w.send_review_at is not null);
end $$;

create or replace function public.cmd_send_track(p_provider text, p_kind text, p_at timestamptz, p_url text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r send_recipients; d send_deliveries;
begin
  select * into d from send_deliveries where provider_id = p_provider;
  if found then
    if p_kind = 'delivered' then
      update send_deliveries set delivered_at = coalesce(delivered_at, p_at) where id = d.id;
    elsif p_kind = 'opened' then
      update send_deliveries set opened_at = coalesce(opened_at, p_at), open_count = open_count + 1 where id = d.id;
    elsif p_kind = 'clicked' then
      update send_deliveries set clicked_at = coalesce(clicked_at, p_at), click_count = click_count + 1, opened_at = coalesce(opened_at, p_at) where id = d.id;
    elsif p_kind = 'bounced' then
      update send_deliveries set bounced_at = coalesce(bounced_at, p_at) where id = d.id;
      update contact_identities set bounced_at = coalesce(bounced_at, p_at) where workspace_id = d.workspace_id and kind = 'email' and lower(value) = lower(d.to_addr);
    elsif p_kind = 'complained' then
      update send_deliveries set complained_at = coalesce(complained_at, p_at) where id = d.id;
      perform cmd_send_violation_check(d.workspace_id);
    end if;
    return;
  end if;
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
    update send_recipients set unsub_at = coalesce(unsub_at, p_at), complained_at = coalesce(complained_at, p_at) where id = r.id;
    if r.contact_id is not null then
      perform cmd_send_pref(r.workspace_id, jsonb_build_object('type', 'system'), r.contact_id, 'mail', true, 'link');
    end if;
    perform cmd_send_violation_check(r.workspace_id);
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['send_window(uuid, timestamptz)', 'cmd_send_violation_check(uuid)', 'cmd_send_violation_release(uuid, jsonb)', 'cmd_send_status(uuid)', 'cmd_send_track(text, text, timestamptz, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
