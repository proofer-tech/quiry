-- 레거시 표 주간 감시(티켓 e2cd93ad): 줄마다 주 1회 지난 7일 요청 수를 남기고, 한 주 0 인 redirect 줄은 cron 이 끈다.
-- 앱 서버만 접근한다(RLS 정책 없음). 운영 DB 에는 사람이 적용한다. 멱등.
alter table public.legacy_routes add column if not exists created_at timestamptz not null default now();
-- 줄별 주간 추이: select week_start, n from legacy_weekly where route_id = '...' order by week_start
create table if not exists public.legacy_weekly (
  route_id text not null references public.legacy_routes(id) on delete cascade,
  week_start date not null, -- 집계 구간 시작일(KST). 구간은 week_start 부터 7일
  n integer not null,
  primary key (route_id, week_start)
);
create table if not exists public.legacy_disabled (
  id bigserial primary key,
  route_id text not null references public.legacy_routes(id) on delete cascade,
  disabled_at timestamptz not null default now(),
  weeks integer not null check (weeks >= 1) -- 연속으로 요청이 0 이었던 주 수
);
alter table public.legacy_weekly enable row level security;
alter table public.legacy_disabled enable row level security;
revoke all on public.legacy_weekly, public.legacy_disabled from anon, authenticated;
comment on table public.legacy_weekly is '레거시 표 줄별 주간 요청 수';
comment on table public.legacy_disabled is '요청이 없어 cron 이 끈 레거시 표 줄의 기록';
