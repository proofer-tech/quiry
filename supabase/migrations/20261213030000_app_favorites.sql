-- 멤버별 앱 즐겨찾기(티켓 00f6a9e0). 행이 있으면 그 앱이 즐겨찾기다. 고객(lead)은 항상 즐겨찾기라 행을 두지 않는다.
-- 기본값(행 없음)은 고객만이다. 앱 서버만 접근한다(RLS 정책 없음). 운영 DB 에는 사람이 적용한다.
create table if not exists public.app_favorites (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  app text not null check (app in ('inbox', 'form', 'link', 'send')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, account_id, app)
);
alter table public.app_favorites enable row level security;
revoke all on public.app_favorites from anon, authenticated;
comment on table public.app_favorites is '멤버별 앱 즐겨찾기. 행이 있으면 즐겨찾기, 고객(lead)은 행 없이 항상 즐겨찾기';
