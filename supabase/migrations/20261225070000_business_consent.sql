-- Business+ 월 결제 동의 기록(티켓 6aefc131, 요청 fbd57283). 운영 DB 에는 사람이 적용한다. 멱등.
-- 적용 순서: 20261225060000_plan_price_update.sql -> 이 파일 -> 앱 배포. 앱이 먼저 나가도 콘솔은 깨지지 않는다
-- (BUSINESS_PAY_ENABLED 가 꺼져 있으면 시작 패널이 열리지 않고, 켜졌는데 이 파일이 없으면 동의 기록 단계에서 막혀 결제하지 않는다).
create table if not exists public.business_consents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null,
  version text not null,
  consented_at timestamptz not null default now()
);
create index if not exists business_consents_ws on public.business_consents (workspace_id, consented_at desc);
alter table public.business_consents enable row level security;
revoke all on public.business_consents from anon, authenticated;

-- 동의 기록(소유자 확인은 앱이 한다). 판이 비어 있으면 거절.
create or replace function public.business_consent_record(p_ws uuid, p_account uuid, p_version text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_version, '') = '' then return false; end if;
  insert into business_consents (workspace_id, account_id, version) values (p_ws, p_account, p_version);
  return true;
end $$;

-- 동의한 기록이 있는가(첫 결제 직전 확인).
create or replace function public.business_consent_get(p_ws uuid) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from business_consents where workspace_id = p_ws)
$$;
revoke all on function public.business_consent_record(uuid, uuid, text), public.business_consent_get(uuid) from public, anon, authenticated;
