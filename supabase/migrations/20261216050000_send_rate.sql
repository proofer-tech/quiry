-- SES 부하 대비: 계정 전체 초당 한도를 DB 공유 카운터로 지키고, Throttling 은 큐로 되돌려 지수 백오프로 재시도한다.
-- 되돌리기: drop function cmd_send_requeue(text, text, int, int), ses_rate_take(int, int); drop table ses_rate_slots; alter table send_recipients drop column attempts, drop column retry_at;

-- 최근 발송 시각 기록. 인스턴스가 몇 개든 한 줄로 세므로 슬라이딩 창의 합이 한도를 넘지 않는다
create table if not exists public.ses_rate_slots (at timestamptz not null default clock_timestamp());
create index if not exists ses_rate_slots_at_idx on public.ses_rate_slots (at);
alter table public.ses_rate_slots enable row level security;
revoke all on public.ses_rate_slots from anon, authenticated;

-- 발송 한 통의 자리를 얻는다. 얻으면 0, 못 얻으면 기다릴 밀리초를 돌려준다
create or replace function public.ses_rate_take(p_limit int, p_window_ms int)
returns int language plpgsql security definer set search_path = public as $$
declare n int; oldest timestamptz; t timestamptz := clock_timestamp(); w interval := make_interval(secs => p_window_ms / 1000.0);
begin
  perform pg_advisory_xact_lock(hashtext('ses_rate_slots'));
  t := clock_timestamp(); -- 잠금을 기다린 시간만큼 지났다
  delete from ses_rate_slots where at < t - interval '10 seconds';
  select count(*), min(at) into n, oldest from (select at from ses_rate_slots where at > t - w order by at desc limit p_limit) x;
  if n < p_limit then insert into ses_rate_slots (at) values (t); return 0; end if;
  return greatest(1, ceil(extract(epoch from (oldest + w - t)) * 1000)::int);
end $$;

-- 재시도 상태: 몇 번째 시도인지, 언제부터 다시 보낼 수 있는지
alter table public.send_recipients add column if not exists attempts int not null default 0;
alter table public.send_recipients add column if not exists retry_at timestamptz;

-- Throttling 으로 못 보낸 사람을 queued 로 되돌린다. 시도가 p_max 를 넘으면 failed 로 끝내고 사유를 남긴다
create or replace function public.cmd_send_requeue(p_recipient text, p_error text, p_delay_sec int, p_max int)
returns text language plpgsql security definer set search_path = public as $$
declare a int;
begin
  update send_recipients set attempts = attempts + 1 where id = p_recipient and status = 'sending' returning attempts into a;
  if a is null then return null; end if;
  if a > p_max then
    update send_recipients set status = 'failed', retry_at = null, error = left('throttled_giveup: ' || coalesce(p_error, ''), 300) where id = p_recipient;
    return 'failed';
  end if;
  update send_recipients set status = 'queued', retry_at = now() + make_interval(secs => p_delay_sec), error = left(p_error, 300) where id = p_recipient;
  return 'queued';
end $$;

do $$
declare f text;
begin
  foreach f in array array['ses_rate_take(int, int)', 'cmd_send_requeue(text, text, int, int)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
