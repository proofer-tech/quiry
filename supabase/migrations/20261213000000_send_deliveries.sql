-- 센드 발송 계층의 건별 기록: 문의 답변 알림 메일과 문자가 센드를 거쳐 나간다(20261207010000 의 캠페인 기록과 별개).
-- 센드 연동이 꺼져 있어도 발송과 기록은 계속되고 화면만 숨는다(send_is_on 은 화면에만 쓴다).
-- 쓰기는 앱 서버(서비스 키)가 cmd_send_delivery_* 와 cmd_send_track 으로만 한다. 운영 DB 에는 사람이 적용한다(멱등).
-- 되돌리기: drop table public.send_deliveries; cmd_send_track 은 20261207010000 의 정의로 다시 만든다.
create table if not exists public.send_deliveries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  channel text not null check (channel in ('mail', 'sms')),
  source text not null default 'notify',          -- 호출한 쪽(알림 어댑터 등)
  notification_id uuid,
  to_addr text not null,                          -- 메일 주소 또는 전화번호
  subject text not null default '',
  status text not null default 'sending' check (status in ('sending', 'sent', 'skipped', 'failed')),
  provider_id text,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  delivered_at timestamptz,
  opened_at timestamptz,
  open_count int not null default 0,
  clicked_at timestamptz,
  click_count int not null default 0,
  bounced_at timestamptz,
  complained_at timestamptz
);
create index if not exists send_deliveries_ws_idx on public.send_deliveries (workspace_id, created_at desc);
create index if not exists send_deliveries_provider_idx on public.send_deliveries (provider_id) where provider_id is not null;
alter table public.send_deliveries enable row level security;
revoke all on public.send_deliveries from anon, authenticated;

-- 보내기 전에 기록을 먼저 남긴다
create or replace function public.cmd_send_delivery_open(p_ws uuid, p_channel text, p_to text, p_subject text, p_source text default 'notify', p_notification uuid default null)
returns uuid language sql security definer set search_path = public as $$
  insert into send_deliveries (workspace_id, channel, to_addr, subject, source, notification_id)
  values (p_ws, p_channel, p_to, left(coalesce(p_subject, ''), 200), p_source, p_notification) returning id
$$;

create or replace function public.cmd_send_delivery_mark(p_id uuid, p_status text, p_provider text default null, p_error text default null)
returns void language sql security definer set search_path = public as $$
  update send_deliveries set status = p_status, provider_id = coalesce(p_provider, provider_id), error = left(p_error, 300),
    sent_at = case when p_status = 'sent' then now() else sent_at end
  where id = p_id
$$;

-- 반응 기록: 캠페인 받는 사람이면 그쪽, 아니면 건별 기록에 붙인다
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
    update send_recipients set unsub_at = coalesce(unsub_at, p_at) where id = r.id;
    if r.contact_id is not null then
      perform cmd_send_pref(r.workspace_id, jsonb_build_object('type', 'system'), r.contact_id, 'mail', true, 'link');
    end if;
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['cmd_send_delivery_open(uuid, text, text, text, text, uuid)', 'cmd_send_delivery_mark(uuid, text, text, text)', 'cmd_send_track(text, text, timestamptz, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
