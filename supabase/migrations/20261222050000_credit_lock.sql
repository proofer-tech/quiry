-- 잔액 0 처리(설계/크레딧과-플랜.md 6절, 티켓 1c6fe129). 운영 DB 에는 사람이 적용한다. 멱등.
-- 선행: 20261222030000_credit_ledger.sql, 20261222040000_credit_deduct_points.sql.
-- 최종 고객 행동(대화, 설문 응답, 동의)은 받아 두고 차감이 모자라면(deduct_state = pending) locked_at 을 달아 콘솔 열람만 막는다.
-- 풀기: credit_buckets 에 묶음이 생기면(월 지급, 충전, 운영 지급) credits_unlock 이 잠긴 순서대로 차감하며 푼다.
-- 링크 클릭은 잔액이 없으면 앱이 3초 화면으로 보내고, 그 클릭은 link_clicks.direct = false 로 남아 차감하지 않는다.
-- 사전 차단(메일 등)은 credit_short 한 곳으로 판정한다. 되돌리기는 파일 맨 아래.

alter table public.conversations add column if not exists locked_at timestamptz;
alter table public.form_responses add column if not exists locked_at timestamptz;
alter table public.consent_events add column if not exists locked_at timestamptz;
alter table public.link_clicks add column if not exists direct boolean not null default false;
comment on column public.link_clicks.direct is '이 클릭이 3초 화면 없이 바로 이동했는지(앱이 기록 때 정한다). 1분 잡은 direct 인 클릭만 차감한다.';
create index if not exists conversations_credit_locked on public.conversations (locked_at) where locked_at is not null;
create index if not exists form_responses_credit_locked on public.form_responses (locked_at) where locked_at is not null;
create index if not exists consent_events_credit_locked on public.consent_events (locked_at) where locked_at is not null;

-- 가용 잔액: 만료되지 않은 묶음의 합. 한도 없는 플랜(Partner)은 null.
create or replace function public.credit_available(p_ws uuid) returns bigint language sql stable security definer set search_path = public as $$
  select case when plan_value(p_ws, 'monthly_credits') is null then null
    else coalesce((select sum(remaining) from credit_buckets where workspace_id = p_ws and remaining > 0 and (expires_at is null or expires_at > now())), 0) end
$$;
-- 사전 차단 판정: 이만큼 쓰려 할 때 모자라는 양(0 이면 된다). 장부는 건드리지 않는다. 한도 없는 플랜은 0.
create or replace function public.credit_short(p_ws uuid, p_meter text, p_qty int) returns bigint language plpgsql stable security definer set search_path = public as $$
declare v_rate int; v_av bigint;
begin
  select rate into v_rate from credit_rates where meter = p_meter and effective_from <= now() order by effective_from desc limit 1;
  if v_rate is null then raise exception 'unknown_meter:%', p_meter; end if;
  v_av := credit_available(p_ws);
  if v_av is null then return 0; end if;
  return greatest(0, v_rate::bigint * greatest(p_qty, 0) - v_av);
end $$;
revoke all on function public.credit_available(uuid), public.credit_short(uuid, text, int) from public, anon, authenticated;
grant execute on function public.credit_available(uuid), public.credit_short(uuid, text, int) to service_role;

-- 트리거: 모자라 pending 이면 locked_at 을 단다(공통 계산은 credit_deduct 가 한다). 풀 때 순서가 갈리도록 now() 가 아니라 clock_timestamp() 를 쓴다.
create or replace function public.credit_on_message() returns trigger language plpgsql security definer set search_path = public as $$
declare c record; v_n int; v text;
begin
  if new.kind <> 'message' or new.sender_type <> 'contact' then return new; end if;
  select id, workspace_id, form_id, source, import_id into c from conversations where id = new.conversation_id;
  if not found or c.source <> 'quiry' or c.import_id is not null then return new; end if;
  select count(*) into v_n from messages where conversation_id = c.id and kind = 'message' and sender_type = 'contact' and id <> new.id;
  if v_n <> (case when c.form_id is null then 0 else 1 end) then return new; end if;
  v := credit_deduct(c.workspace_id, 'conversation', 'conversation', c.id::text);
  update conversations set deduct_state = v, locked_at = case when v = 'pending' then clock_timestamp() end where id = c.id and deduct_state is null;
  return new;
end $$;

create or replace function public.credit_on_form_response() returns trigger language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if new.draft or new.deduct_state is not null then return new; end if;
  if tg_op = 'UPDATE' and not old.draft then return new; end if;
  v := credit_deduct(new.workspace_id, 'form_response', 'form_response', new.id::text);
  if tg_op = 'INSERT' then
    new.deduct_state := v;
    if v = 'pending' then new.locked_at := clock_timestamp(); end if;
  else
    update form_responses set deduct_state = v, locked_at = case when v = 'pending' then clock_timestamp() end where id = new.id;
  end if;
  return new;
end $$;

create or replace function public.credit_on_consent_event() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'granted' then
    new.deduct_state := credit_deduct(new.workspace_id, 'consent', 'consent_event', new.id::text);
    if new.deduct_state = 'pending' then new.locked_at := clock_timestamp(); end if;
  else
    new.deduct_state := 'none';
  end if;
  return new;
end $$;

-- 링크 클릭 잡: 앱이 direct 로 기록한 클릭만 1, 그 밖은 none. 모자라면 묶음 전체를 pending 으로 둔다(링크 클릭은 잠그지 않는다: 3초 화면으로 가므로 pending 은 드문 경쟁 상태뿐).
create or replace function public.credit_link_clicks(p_limit int default 20000)
returns table (ws uuid, n int, st text) language plpgsql security definer set search_path = public as $$
declare w uuid; v_ids text[]; v_state text;
begin
  for w in select distinct lc.workspace_id from link_clicks lc where lc.deduct_state is null loop
    update link_clicks lc set deduct_state = 'none' where lc.workspace_id = w and lc.deduct_state is null and not lc.direct;
    select array_agg(x.id order by x.id) into v_ids from (
      select lc.id from link_clicks lc where lc.workspace_id = w and lc.deduct_state is null order by lc.id limit p_limit for update skip locked) x;
    if v_ids is null then continue; end if;
    v_state := credit_deduct(w, 'link_click', 'link_click_batch', v_ids[1], cardinality(v_ids));
    update link_clicks lc set deduct_state = v_state where lc.id = any (v_ids);
    ws := w; n := cardinality(v_ids); st := v_state;
    return next;
  end loop;
end $$;

-- cmd_link_click: 앱이 정한 direct 를 같이 저장한다(없으면 false).
create or replace function public.cmd_link_click(p_link uuid, p_id text, p_row jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_ws uuid;
begin
  select workspace_id into v_ws from links where id = p_link and deleted_at is null and status = 'active';
  if v_ws is null then return; end if;
  insert into link_clicks (id, link_id, workspace_id, utm, click_ids, referrer_domain, device, os, browser, country, region, qr, visitor, direct)
  values (p_id, p_link, v_ws, coalesce(p_row->'utm', '{}'), coalesce(p_row->'click_ids', '{}'), p_row->>'referrer_domain',
    p_row->>'device', p_row->>'os', p_row->>'browser', p_row->>'country', p_row->>'region', coalesce((p_row->>'qr')::boolean, false), p_row->>'visitor',
    coalesce((p_row->>'direct')::boolean, false));
  perform emit_event(v_ws, 'link.clicked', 'link', p_link, jsonb_build_object('type', 'system'),
    jsonb_build_object('link_id', p_link, 'click_id', p_id, 'qr', coalesce((p_row->>'qr')::boolean, false), 'visibility', 'internal'));
end $$;

-- 풀기: 잠긴 행을 잠긴 순서대로 차감하며 푼다. 모자라면 거기서 멈춘다(순서를 지킨다). 푼 건수를 돌려주고, 하나라도 풀면 이벤트를 남겨 멈춘 예약 발송을 깨운다.
create or replace function public.credits_unlock(p_ws uuid, p_limit int default 1000) returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_n int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('credit:' || p_ws::text));
  for r in
    select * from (
      select 'conversations'::text tbl, 'conversation'::text meter, 'conversation'::text ref_type, id::text ref_id, id::text pk, locked_at from conversations where workspace_id = p_ws and locked_at is not null
      union all
      select 'form_responses', 'form_response', 'form_response', id::text, id::text, locked_at from form_responses where workspace_id = p_ws and locked_at is not null
      union all
      select 'consent_events', 'consent', 'consent_event', id::text, id::text, locked_at from consent_events where workspace_id = p_ws and locked_at is not null
    ) l order by locked_at, tbl, pk limit p_limit
  loop
    exit when consume_credit(p_ws, r.meter, 1, r.ref_type, r.ref_id) > 0;
    execute format('update public.%I set locked_at = null, deduct_state = ''paid'' where id = $1::%s', r.tbl, case r.tbl when 'consent_events' then 'bigint' else 'uuid' end) using r.pk;
    v_n := v_n + 1;
  end loop;
  if v_n > 0 then
    perform emit_event(p_ws, 'workspace.credits_unlocked', 'workspace', p_ws, jsonb_build_object('type', 'system'), jsonb_build_object('unlocked', v_n, 'visibility', 'internal'));
  end if;
  return v_n;
end $$;
revoke all on function public.credits_unlock(uuid, int) from public, anon, authenticated;
grant execute on function public.credits_unlock(uuid, int) to service_role;

-- 묶음이 생기면(월 지급, 충전, 운영 지급) 바로 푼다.
create or replace function public.credit_buckets_unlock() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.remaining > 0 then perform credits_unlock(new.workspace_id); end if;
  return null;
end $$;
drop trigger if exists credit_buckets_unlock on public.credit_buckets;
create trigger credit_buckets_unlock after insert on public.credit_buckets for each row execute function public.credit_buckets_unlock();

-- 80%, 100% 도달: 그 달 한 번씩 이벤트(workspace.credit_threshold)를 남긴다. 콘솔 알림이 읽고, 메일은 앱 플래그(CREDIT_NOTICE_MAIL)가 켜질 때만 나간다.
-- 중복 방지는 usage_over 와 같이 events 에서 같은 level, period 를 찾는다.
create or replace function public.credit_threshold_check() returns trigger language plpgsql security definer set search_path = public as $$
declare v_av bigint; v_tot bigint; v_level int; v_period text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM');
begin
  if plan_value(new.workspace_id, 'monthly_credits') is null then return null; end if;
  select coalesce(sum(remaining), 0), coalesce(sum(amount), 0) into v_av, v_tot from credit_buckets
    where workspace_id = new.workspace_id and (expires_at is null or expires_at > now()) and (remaining > 0 or amount > 0);
  if v_tot <= 0 then return null; end if;
  v_level := case when v_av <= 0 then 100 when v_av * 5 <= v_tot then 80 else 0 end;
  if v_level = 0 then return null; end if;
  if v_level = 100 and not exists (select 1 from events where workspace_id = new.workspace_id and type = 'workspace.credit_threshold' and payload->>'period' = v_period and payload->>'level' = '80') then
    perform emit_event(new.workspace_id, 'workspace.credit_threshold', 'workspace', new.workspace_id, jsonb_build_object('type', 'system'), jsonb_build_object('level', 80, 'period', v_period, 'remaining', v_av, 'total', v_tot, 'console', true));
  end if;
  if not exists (select 1 from events where workspace_id = new.workspace_id and type = 'workspace.credit_threshold' and payload->>'period' = v_period and payload->>'level' = v_level::text) then
    perform emit_event(new.workspace_id, 'workspace.credit_threshold', 'workspace', new.workspace_id, jsonb_build_object('type', 'system'), jsonb_build_object('level', v_level, 'period', v_period, 'remaining', v_av, 'total', v_tot, 'console', true));
  end if;
  return null;
end $$;
drop trigger if exists credit_buckets_threshold on public.credit_buckets;
create trigger credit_buckets_threshold after update of remaining on public.credit_buckets for each row when (new.remaining < old.remaining) execute function public.credit_threshold_check();

-- 콘솔이 읽는 상태: 잔액, 이번 달 지급, 잠긴 건수. 한도 없는 플랜이면 available 이 null.
create or replace function public.credit_status(p_ws uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('available', credit_available(p_ws), 'monthly', plan_value(p_ws, 'monthly_credits'),
    'locked_conversations', (select count(*) from conversations where workspace_id = p_ws and locked_at is not null),
    'locked_responses', (select count(*) from form_responses where workspace_id = p_ws and locked_at is not null),
    'locked_consents', (select count(*) from consent_events where workspace_id = p_ws and locked_at is not null))
$$;
revoke all on function public.credit_status(uuid) from public, anon, authenticated;
grant execute on function public.credit_status(uuid) to service_role;

-- 되돌리기: drop trigger credit_buckets_unlock on public.credit_buckets; drop trigger credit_buckets_threshold on public.credit_buckets;
--   drop function public.credits_unlock(uuid, int), public.credit_status(uuid), public.credit_short(uuid, text, int), public.credit_available(uuid);
--   locked_at 열과 link_clicks.direct 는 남겨 둬도 읽는 곳이 없으면 무해하다.
