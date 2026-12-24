#!/bin/sh
# QA 0092ace0 (TC 41e654be): PayApp 카드 결제 보완 통합 하네스. 저장소 루트에서 실행: sh scripts/qa-payapp/run.sh
# DB: 임시 postgres 17 에 024000 -> 090000 마이그레이션을 순서대로 두 번(멱등) 적용하고 cases.sql, cases2.sql 을 돈다.
# 앱: 전역 fetch 를 가로채 supabase 와 PayApp 호출을 본다(app.ts, route.ts, mcp.ts). 실제 PayApp 은 부르지 않는다.
# package.json test 에는 넣지 않는다(결함 티켓 71fa58eb, 514b6d12, 80d6feaa 가 고쳐지기 전에는 FAIL 7건이 남는다).
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgqa.XXXXXX); P=${PGPORT_TEST:-54987}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}; H=scripts/qa-payapp
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null 2>&1
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
Q() { "$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 "$@" postgres; }
Q -f $H/setup.sql >/dev/null 2>&1 || { echo "FAIL setup"; exit 1; }
Q -f $H/apply.sql >/dev/null 2>&1 && echo "PASS 마이그레이션 024000->090000 적용" || echo "FAIL 마이그레이션 적용"
Q -f $H/apply.sql >/dev/null 2>&1 && echo "PASS 마이그레이션 두 번째 적용(멱등)" || echo "FAIL 마이그레이션 두 번째 적용"
for f in cases.sql cases2.sql; do Q -f $H/$f 2>&1 | grep -E "PASS|FAIL|ERROR|INFO" | sed 's/^psql[^N]*NOTICE:  //'; done
for f in app.ts route.ts mcp.ts; do NODE_OPTIONS=--conditions=react-server npx -y tsx $H/$f 2>&1 | grep -E "^(PASS|FAIL|ALL|FAILS)"; done
