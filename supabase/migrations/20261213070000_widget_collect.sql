-- 코어 수집 API(티켓 d8703141): POST /api/widget/collect. chat iframe 없이 코어(q.js)가 직접 보내는 방문자 기록.
-- collect_visitors: 코어가 localStorage 에 만든 익명 키(sha256 해시)와 방문자 로그인 사용자(auth.users)의 짝. 이 사용자로 ensure_device 를 불러 기존 chat 경로와 같은 lead 에 닿는다.
-- contact_visits: 방문 기록(url, referrer, 시각). 고객이 지워지면 같이 지운다. 앱 서버만 접근한다(RLS 정책 없음). 운영 DB 에는 사람이 적용한다. 멱등.
create table if not exists public.collect_visitors (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  key_hash text not null,
  auth_user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, key_hash)
);
create table if not exists public.contact_visits (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  url text not null,
  referrer text,
  at timestamptz not null default now()
);
create index if not exists contact_visits_contact_at on public.contact_visits (contact_id, at desc);
alter table public.collect_visitors enable row level security;
alter table public.contact_visits enable row level security;
revoke all on public.collect_visitors, public.contact_visits from anon, authenticated;
comment on table public.collect_visitors is '코어 익명 키(해시)와 방문자 사용자의 짝. 키 원문은 저장하지 않는다';
comment on table public.contact_visits is '코어가 보낸 방문 기록(주소, 이전 주소, 시각). 고객 상세 화면에는 아직 안 보인다';
