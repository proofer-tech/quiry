#!/bin/sh
# 결제 5년 보관(20261226110000) 시험. 임시 postgres 를 띄워 돌린다. 실행: sh scripts/test-payment-retention.sh (postgres 17 필요)
set -e
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgpr.XXXXXX); P=${PGPORT_TEST:-54996}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 postgres <<'SQL'
create role anon; create role authenticated; create role service_role;
create table workspaces (id uuid primary key default gen_random_uuid());
create table payments (id uuid primary key default gen_random_uuid(), workspace_id uuid not null references workspaces(id) on delete cascade, amount int not null, status text not null, provider_ref text, raw jsonb, paid_at timestamptz, created_at timestamptz not null default now(), consent_version text);
create table business_consents (id uuid primary key default gen_random_uuid(), workspace_id uuid not null references workspaces(id) on delete cascade, account_id uuid not null, version text not null, consented_at timestamptz not null default now());
create table payment_cancels (id bigint generated always as identity primary key, payment_id uuid not null references payments(id) on delete cascade, dedupe_key text not null unique, pay_state text not null, won int not null);
\i supabase/migrations/20261226110000_payment_retention.sql
do $$
declare w uuid; w0 uuid; p uuid; q uuid; n int;
begin
  insert into workspaces default values returning id into w;
  insert into workspaces default values returning id into w0;
  insert into payments (workspace_id, amount, status, provider_ref, raw, paid_at, consent_version) values (w, 4900, 'paid', 'm1', '{"recvphone":"01012345678","card_name":"1234-****"}', now() - interval '1 year', 'v1') returning id into p;
  insert into payments (workspace_id, amount, status, provider_ref, paid_at) values (w, 22000, 'paid', 'm2', now() - interval '6 years') returning id into q;
  insert into business_consents (workspace_id, account_id, version) values (w, gen_random_uuid(), 'v1');
  insert into payment_cancels (payment_id, dedupe_key, pay_state, won) values (p, 'k1', '9', 4900);

  -- 결제 없는 워크스페이스: 오류 없이 0행
  assert payment_retention_archive(w0) = 0, 'no payments -> 0 rows';
  delete from workspaces where id = w0;

  assert payment_retention_archive(w) = 4, 'copies 2 payments + 1 consent + 1 cancel';
  assert payment_retention_archive(w) = 0, 'idempotent';
  delete from workspaces where id = w;
  assert (select count(*) from payments) = 0, 'cascade removed originals';
  assert (select count(*) from payment_retention where kind = 'payment') = 2, 'payments kept';
  assert (select count(*) from payment_retention where kind = 'consent' and data->>'version' = 'v1') = 1, 'consent kept';
  assert (select count(*) from payment_retention where kind = 'cancel' and (data->>'won')::int = 4900) = 1, 'cancel kept';
  assert (select count(*) from payment_retention where data ? 'raw' or data::text like '%01012345678%') = 0, 'raw not copied';
  assert (select count(*) from payment_retention where kind = 'payment' and data->>'consent_version' = 'v1') = 1, 'payment consent evidence kept';

  -- 만료: 6년 전 결제(expires 1년 전)는 지우고 나머지는 남긴다
  assert payment_retention_purge() = 1, 'purge expired only';
  assert (select count(*) from payment_retention) = 3, 'young rows remain';
  assert payment_retention_purge() = 0, 'purge again no-op';
end $$;
-- 콘솔 역할은 못 읽고 service_role 만 읽는다
grant usage on schema public to anon, authenticated, service_role;
grant select on payment_retention to service_role;
set role authenticated;
do $$ begin perform 1 from payment_retention; raise exception 'authenticated could read'; exception when insufficient_privilege then null; end $$;
reset role; set role anon;
do $$ begin perform 1 from payment_retention; raise exception 'anon could read'; exception when insufficient_privilege then null; end $$;
reset role; set role service_role;
select count(*) from payment_retention;
do $$ begin perform payment_retention_archive(gen_random_uuid()); end $$;
reset role; set role authenticated;
do $$ begin perform payment_retention_purge(); raise exception 'authenticated could call'; exception when insufficient_privilege then null; end $$;
SQL
echo "payment retention ok"
