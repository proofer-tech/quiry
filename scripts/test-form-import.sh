#!/bin/sh
# 임시 postgres 로 form_responses 가져오기(20261204120000)를 시험한다. 실행: sh scripts/test-form-import.sh (postgres 17 필요)
set -e
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgfi.XXXXXX); P=${PGPORT_TEST:-54997}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
# 한도 함수(contacts_plan_limit)만 실제 정의를 쓰려고 마이그레이션에서 그 함수 한 개를 잘라 온다
sed -n '/^create or replace function public.contacts_plan_limit/,/^end \$\$;/p' supabase/migrations/20261201050001_contact_events.sql > "$D/limit.sql"
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 -v limitsql="$D/limit.sql" -f scripts/test-form-import.sql postgres
