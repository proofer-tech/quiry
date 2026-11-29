-- 개인정보 권리 기능(워크스페이스 삭제, 내보내기, 고객 삭제, 자동 파기). 운영 DB 에는 사람이 승인한 뒤 적용한다.

-- 1. 워크스페이스 삭제 예약: deleted_at 이 찍힌 뒤 30일 동안은 내보내기만 되고, 30일이 지나면 파기 작업이 지운다.
alter table public.workspaces add column if not exists deleted_at timestamptz;

-- 2. 끊긴 웹 푸시 구독: 꺼진 시각을 남겨 30일 지난 것을 지운다. 다시 켜지면 시각을 비운다.
alter table public.subscriptions add column if not exists disabled_at timestamptz;
update public.subscriptions s set disabled_at = now()
  from public.channel_adapters a
  where a.id = s.adapter_id and a.kind = 'web_push' and s.enabled = false and s.disabled_at is null;
create or replace function public.subscriptions_clear_disabled_at() returns trigger language plpgsql as $$
begin
  if new.enabled then new.disabled_at := null; end if;
  return new;
end $$;
drop trigger if exists subscriptions_clear_disabled_at on public.subscriptions;
create trigger subscriptions_clear_disabled_at before update on public.subscriptions
  for each row execute function public.subscriptions_clear_disabled_at();

-- 3. 삭제 기록: 누가, 언제, 무엇을(개수) 지웠는지만 남긴다. 지운 내용은 남기지 않고, 워크스페이스가 지워져도 남도록 외래 키를 두지 않는다.
create table if not exists public.deletion_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,              -- workspace | account | contact | purge
  workspace_id uuid,
  actor_account_id uuid,           -- 사람이 한 삭제. 자동 파기는 null
  counts jsonb not null default '{}'::jsonb
);
create index if not exists deletion_log_at_idx on public.deletion_log (at desc);
alter table public.deletion_log enable row level security;

-- 4. 새 권한 키: 데이터 내보내기. 기본 그룹에는 넣지 않는다(소유자는 항상 가진다). workspace.delete, contact.delete 는 이미 있으면 그대로 둔다.
insert into public.permissions (key, area, description) values
  ('workspace.export', 'workspace', '데이터 내보내기'),
  ('workspace.delete', 'workspace', '워크스페이스 삭제'),
  ('contact.delete', 'contact', '고객 삭제')
on conflict (key) do nothing;
