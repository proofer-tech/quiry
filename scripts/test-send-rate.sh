#!/bin/sh
# 임시 postgres 로 SES 공유 카운터와 Throttling 되돌림(20261216050000)을 시험한다. 실행: sh scripts/test-send-rate.sh (postgres 17 필요)
set -e
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgit.XXXXXX); P=${PGPORT_TEST:-54995}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 -f scripts/test-send-rate.sql postgres
# 동시 두 연결이 각각 10번씩 자리를 요청한다: 한도 14 라 합쳐 14자리만 0 을 받아야 한다
"$B"/psql -h "$D" -p "$P" -U postgres -qAt -c "truncate ses_rate_slots" postgres >/dev/null
for i in 1 2; do "$B"/psql -h "$D" -p "$P" -U postgres -qAt -c "select count(*) filter (where ses_rate_take(14, 60000) = 0) from generate_series(1,10)" postgres > "$D/r$i" & done; wait
G=$(( $(cat "$D/r1") + $(cat "$D/r2") ))
[ "$G" -eq 14 ] && echo "PASS 두 연결 동시 요청의 합이 한도 14 를 넘지 않는다($G)" || { echo "FAIL 합 $G"; exit 1; }
