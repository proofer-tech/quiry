#!/bin/sh
# 임시 postgres 로 카드 없는 Business+ 유예(20261225111000)를 시험한다. 실행: sh scripts/test-no-card-grace.sh (postgres 17 필요)
set -eo pipefail
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgit.XXXXXX); P=${PGPORT_TEST:-54996}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 -f scripts/test-no-card-grace.sql postgres 2>&1 | grep -E "PASS|FAIL|ERROR"
