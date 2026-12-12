-- 레거시 표(티켓 eb3e7cbf): 옛 quiry.me 문의 주소를 새 주소로 보내는 줄과 줄마다 하루 요청 수.
-- mode=redirect 는 301 로 보내고, mode=count 는 그대로 열면서 세기만 한다. enabled=false 로 끄면 그 줄은 지나간다(다음 티켓의 cron 이 끈다).
-- pattern 은 정규식(앞뒤를 닫는다), target 의 $1 $2 는 그 묶음이다. 줄은 priority 오름차순으로 처음 맞는 것 하나만 쓴다.
-- 앱 서버만 접근한다(RLS 정책 없음). 운영 DB 에는 사람이 적용한다. 멱등.
create table if not exists public.legacy_routes (
  id text primary key,
  pattern text not null,
  target text,
  mode text not null check (mode in ('redirect', 'count')),
  priority int not null default 100,
  enabled boolean not null default true,
  note text,
  updated_at timestamptz not null default now(),
  check ((mode = 'redirect') = (target is not null))
);
create table if not exists public.legacy_hits (
  route_id text not null references public.legacy_routes(id) on delete cascade,
  day date not null,
  n integer not null default 0,
  primary key (route_id, day)
);
alter table public.legacy_routes enable row level security;
alter table public.legacy_hits enable row level security;
revoke all on public.legacy_routes, public.legacy_hits from anon, authenticated;
comment on table public.legacy_routes is '옛 quiry.me 경로와 새 주소의 짝. mode redirect 는 301, count 는 그대로 열고 세기만';
comment on table public.legacy_hits is '레거시 표 줄별 하루(KST) 요청 수';

-- 요청 한 건을 센다(앱이 응답 뒤에 부른다). 없는 줄이면 무시한다.
create or replace function public.legacy_hit(p_route text) returns void language sql as $$
  insert into public.legacy_hits (route_id, day, n)
  select id, (now() at time zone 'Asia/Seoul')::date, 1 from public.legacy_routes where id = p_route
  on conflict (route_id, day) do update set n = public.legacy_hits.n + 1
$$;
revoke all on function public.legacy_hit(text) from public, anon, authenticated;

insert into public.legacy_routes (id, pattern, target, mode, priority, note) values
  ('console-lead-list',   '^/console/([^/]+)/contacts/?$',   'https://lead.quiry.me/$1',                 'redirect', 10, '고객 목록'),
  ('console-lead-detail', '^/console/([^/]+)/contacts/(.+)$', 'https://lead.quiry.me/$1/contacts/$2',     'redirect', 11, '고객 상세와 그 아래'),
  ('console-chat',        '^/console/([^/]+)(/.*)?$',        'https://chat.quiry.me/console/$1$2',       'redirect', 20, '문의 콘솔(받은 문의, 설정). /console 자체는 남는다'),
  ('inquiry-pages',       '^/c(/.*)?$',                      'https://chat.quiry.me/c$1',                'redirect', 30, '문의 페이지(모바일, 공유 링크)'),
  ('landing-en',          '^/en/?$',                         'https://chat.quiry.me/en',                 'redirect', 40, '문의 랜딩 영어'),
  ('channeltalk',         '^(/en)?/channeltalk/?$',          'https://chat.quiry.me$1/channeltalk',      'redirect', 41, '채널톡 이관'),
  ('docs',                '^(/en)?/docs(/.*)?$',             'https://chat.quiry.me$1/docs$2',           'redirect', 42, '매뉴얼'),
  ('widget-js',           '^/w\.js$',                        null,                                       'count',    50, '고객 사이트 설치 경로(옮기지 않음)'),
  ('module-js',           '^/m\.js$',                        null,                                       'count',    51, '고객 사이트 설치 경로(옮기지 않음)'),
  ('module-files',        '^/m/.+\.js$',                     null,                                       'count',    52, '고객 사이트 설치 경로(옮기지 않음)'),
  ('widget-frame',        '^/w/.+$',                         null,                                       'count',    53, '위젯 iframe(옮기지 않음)')
on conflict (id) do nothing;
