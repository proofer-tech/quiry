-- 남용 상한 2: API 와 MCP 호출 기록(api_calls)과 토큰별 분당, 하루 상한(2026-12-21).
-- 운영 DB 에는 적용하지 않았다(로컬 시험만). 적용은 사람이 한다.

alter table public.api_tokens add column if not exists rate_per_min int not null default 60 check (rate_per_min > 0);
alter table public.api_tokens add column if not exists rate_per_day int not null default 10000 check (rate_per_day > 0);
comment on column public.api_tokens.rate_per_min is '이 토큰의 분당 호출 상한(최근 60초). 소유자가 콘솔에서 올린다';
comment on column public.api_tokens.rate_per_day is '이 토큰의 하루 호출 상한(최근 24시간). 소유자가 콘솔에서 올린다';

create table if not exists public.api_calls (
  id bigserial primary key,
  token_id uuid not null references public.api_tokens(id) on delete cascade,
  at timestamptz not null default now(),
  path text not null,
  status int not null  -- 200: 통과, 429: 상한으로 막음
);
create index if not exists api_calls_token_at on public.api_calls (token_id, at desc);
create index if not exists api_calls_at on public.api_calls (at);
alter table public.api_calls enable row level security;
comment on table public.api_calls is 'API 와 MCP 호출 기록. 상태는 통과(200)와 상한으로 막음(429)만 남긴다. 서버만 읽고 쓴다';

-- 호출 하나를 기록하고 상한을 판정한다. 통과면 0, 막으면 다시 시도할 수 있기까지 남은 초를 돌려준다.
-- 막힌 호출(429)은 세지 않으므로 계속 두드려도 풀리는 시각이 밀리지 않는다. 토큰별 advisory lock 으로 동시 호출도 상한을 넘지 못한다.
create or replace function public.api_call_take(p_token uuid, p_path text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_min int; v_day int; n int; wait_s int := 0; oldest timestamptz;
begin
  select rate_per_min, rate_per_day into v_min, v_day from api_tokens where id = p_token;
  if not found then return 0; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_token::text, 0));
  select count(*), min(at) into n, oldest from api_calls where token_id = p_token and status = 200 and at > now() - interval '60 seconds';
  if n >= v_min then
    wait_s := greatest(1, ceil(extract(epoch from oldest + interval '60 seconds' - now()))::int);
  else
    select count(*), min(at) into n, oldest from api_calls where token_id = p_token and status = 200 and at > now() - interval '24 hours';
    if n >= v_day then wait_s := greatest(1, ceil(extract(epoch from oldest + interval '24 hours' - now()))::int); end if;
  end if;
  insert into api_calls (token_id, path, status) values (p_token, left(p_path, 200), case when wait_s > 0 then 429 else 200 end);
  return wait_s;
end $$;
revoke all on function public.api_call_take(uuid, text) from public, anon, authenticated;
grant execute on function public.api_call_take(uuid, text) to service_role;

-- 이상 접근: 최근 1시간 호출이 앞선 24시간의 시간당 평균보다 10배 이상이고 100회 이상인 토큰.
create or replace function public.api_call_surges()
returns table (token_id uuid, workspace_id uuid, name text, last_hour bigint, avg_hour numeric)
language sql stable security definer set search_path = public as $$
  select t.id, t.workspace_id, t.name, c.last_hour, c.prev / 24.0
  from (select token_id,
               count(*) filter (where at > now() - interval '1 hour') as last_hour,
               count(*) filter (where at <= now() - interval '1 hour') as prev
        from api_calls where at > now() - interval '25 hours' and status = 200 group by token_id) c
  join api_tokens t on t.id = c.token_id
  where t.revoked_at is null and c.last_hour >= 100 and c.last_hour >= 10 * greatest(c.prev / 24.0, 1);
$$;
revoke all on function public.api_call_surges() from public, anon, authenticated;
grant execute on function public.api_call_surges() to service_role;
-- ponytail: 오래된 api_calls 는 지우지 않는다. 행이 수천만이 되면 30일 지난 행을 purge 크론에 넣는다
