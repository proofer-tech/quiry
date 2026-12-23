#!/bin/bash
# claimable_ref_daily 뷰가 생성, 연결 두 사건을 ref 별로 세는지 임시 postgres 로 확인한다
set -e
export LC_ALL=C
export PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH
D=$(mktemp -d /tmp/crd.XXXX); P=54399
initdb -D "$D" -A trust >/dev/null; pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
trap 'pg_ctl -D "$D" -m immediate stop >/dev/null; rm -rf "$D"' EXIT
Q="psql -h $D -p $P -d postgres -v ON_ERROR_STOP=1 -qtA"
$Q -c "create role anon; create role authenticated; create table claimables(ref text, created_at timestamptz default now(), claimed_at timestamptz);"
$Q -f "$(dirname "$0")/../supabase/migrations/20261223060000_claimable_ref_daily.sql"
$Q -c "insert into claimables(ref,claimed_at) values ('llms-chat',now()),('llms-chat',null),('x',null),(null,null);"
OUT=$($Q -c "select ref||':'||created||':'||claimed from claimable_ref_daily order by ref")
echo "$OUT"
[ "$OUT" = $':1:0\nllms-chat:2:1\nx:1:0' ] && echo ok || { echo FAIL; exit 1; }
