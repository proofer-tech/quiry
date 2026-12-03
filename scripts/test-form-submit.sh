#!/bin/sh
# 임시 postgres 로 scripts/test-form-submit.sql 을 돌린다. 실행: sh scripts/test-form-submit.sh (postgres 17 필요)
set -e
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgf.XXXXXX); P=${PGPORT_TEST:-54999}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
"$B"/psql -h "$D" -p "$P" -U postgres -q -f scripts/test-form-submit.sql postgres
"$B"/psql -h "$D" -p "$P" -U postgres -q -c "create database fp" postgres
"$B"/psql -h "$D" -p "$P" -U postgres -q -f scripts/test-form-perms.sql fp
