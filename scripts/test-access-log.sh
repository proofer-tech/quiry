#!/bin/sh
# access_logs 권한 시험(20261225103000): anon, authenticated 는 읽기와 쓰기가 거절되고 service_role 만 된다. 임시 postgres 를 띄운다. 실행: sh scripts/test-access-log.sh (postgres 17 필요)
set -e
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgal.XXXXXX); P=${PGPORT_TEST:-54996}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 postgres <<'SQL'
create role anon; create role authenticated; create role service_role bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
\i supabase/migrations/20261225103000_access_logs.sql
grant all on public.access_logs to service_role; grant all on sequence public.access_logs_id_seq to service_role;
set role service_role;
insert into access_logs (kind, path) values ('api', '/x');
do $$ begin assert (select count(*) from access_logs) = 1, 'service_role 읽기'; end $$;
reset role;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set role %I', r);
    begin perform count(*) from access_logs; raise exception '% 읽기가 됨', r; exception when insufficient_privilege then null; end;
    begin insert into access_logs (kind) values ('x'); raise exception '% 쓰기가 됨', r; exception when insufficient_privilege then null; end;
    reset role;
  end loop;
  assert exists (select 1 from pg_indexes where indexname = 'access_logs_at_idx'), 'at 인덱스';
  assert (select relrowsecurity from pg_class where relname = 'access_logs'), 'RLS';
  raise notice 'PASS';
end $$;
SQL
