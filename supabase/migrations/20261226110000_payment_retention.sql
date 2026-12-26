-- 결제 기록 5년 보관. 처리방침이 "계약과 대금 결제 기록 5년 보관"을 약속하는데 payments, business_consents, payment_cancels 는
-- workspaces 를 on delete cascade 로 참조해서 워크스페이스를 지우면 같이 사라진다. 지우기 직전에 이 표로 복사한다(워크스페이스와 FK 없음).
-- 담는 것: 결제(payments 에서 raw 만 뺀 전부), 동의(문구 버전, 시각, 계정, 팩 내역), 취소 기록.
-- 안 담는 것: payments.raw. PayApp 통보 원문이라 전화번호와 가린 카드번호가 들었고, 금액과 상태와 거래번호(provider_ref)와 동의 증거는 raw 없이도 남는다.
-- expires_at: 결제일(paid_at, 없으면 created_at) + 5년. 동의는 같은 워크스페이스의 첫 결제일이 아니라 동의 시각 + 5년.
create table if not exists public.payment_retention (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('payment', 'consent', 'cancel')),
  source_id text not null,
  workspace_id uuid not null,
  data jsonb not null,
  archived_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (kind, source_id)
);
create index if not exists payment_retention_expires on public.payment_retention (expires_at);
alter table public.payment_retention enable row level security;
revoke all on public.payment_retention from anon, authenticated;

-- 복사(멱등: 이미 옮긴 행은 건너뛴다). 결제도 동의도 없으면 아무 행도 만들지 않는다. 반환: 새로 옮긴 행 수.
create or replace function public.payment_retention_archive(p_ws uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; k int;
begin
  insert into payment_retention (kind, source_id, workspace_id, data, expires_at)
    select 'payment', p.id::text, p.workspace_id, to_jsonb(p) - 'raw', coalesce(p.paid_at, p.created_at) + interval '5 years'
    from payments p where p.workspace_id = p_ws
    on conflict (kind, source_id) do nothing;
  get diagnostics k = row_count; n := n + k;
  insert into payment_retention (kind, source_id, workspace_id, data, expires_at)
    select 'consent', c.id::text, c.workspace_id, to_jsonb(c), c.consented_at + interval '5 years'
    from business_consents c where c.workspace_id = p_ws
    on conflict (kind, source_id) do nothing;
  get diagnostics k = row_count; n := n + k;
  insert into payment_retention (kind, source_id, workspace_id, data, expires_at)
    select 'cancel', x.id::text, p.workspace_id, to_jsonb(x), coalesce(p.paid_at, p.created_at) + interval '5 years'
    from payment_cancels x join payments p on p.id = x.payment_id where p.workspace_id = p_ws
    on conflict (kind, source_id) do nothing;
  get diagnostics k = row_count; n := n + k;
  return n;
end $$;

-- 만료 정리. runPurge 가 부른다. 반환: 지운 행 수.
create or replace function public.payment_retention_purge() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from payment_retention where expires_at < now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.payment_retention_archive(uuid), public.payment_retention_purge() from public, anon, authenticated;
grant execute on function public.payment_retention_archive(uuid), public.payment_retention_purge() to service_role;
