-- 내 알림 > 받을 사이트. 계정이 알림을 끈 사이트만 행으로 둔다(행이 없으면 받는다, 새 사이트도 기본은 받음).
-- 범위 밖이 된 사이트의 행은 남아 있어도 발송 판정이 권한을 따로 보므로 영향이 없다.
create table if not exists public.notify_site_prefs (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  widget_id uuid not null,
  muted boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (account_id, widget_id),
  constraint notify_site_prefs_widget_fk foreign key (widget_id, workspace_id) references public.widgets (id, workspace_id) on delete cascade
);
-- 서버(service role)만 읽고 쓴다. 정책이 없으면 authenticated 는 막힌다
alter table public.notify_site_prefs enable row level security;
