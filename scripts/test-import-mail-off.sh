#!/bin/sh
# 임시 postgres 로 발송 메일 안 받음 가져오기(20261223070000)을 시험한다. 실행: sh scripts/test-import-mail-off.sh (postgres 17 필요)
set -e
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgit.XXXXXX); P=${PGPORT_TEST:-54995}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 -f scripts/test-import-mail-off.sql postgres
