#!/bin/sh
# 임시 postgres 로 가져오기 반영 함수(20261228020000)을 시험한다. 실행: sh scripts/test-import-apply.sh (postgres 17 필요)
set -e
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgit.XXXXXX); P=${PGPORT_TEST:-54995}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 -f scripts/test-import-apply.sql postgres

# 동시 시작: 앞의 시작이 커밋하기 전에 온 뒤의 시작은 잠금에서 기다렸다가 거절된다
q() { "$B"/psql -h "$D" -p "$P" -U postgres -qAt -v ON_ERROR_STOP=1 "$@" postgres; }
q -c "insert into accounts (id) values ('00000000-0000-0000-0000-0000000000a1'); insert into workspaces (id) values ('00000000-0000-0000-0000-0000000000b1')"
CALL="select cmd_import_begin('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'contacts', 'c.csv', p_token => gen_random_uuid(), p_sha256 => 'same', p_planned => now() - interval '5 seconds')"
printf 'begin;\n%s;\nselect pg_sleep(2);\ncommit;\n' "$CALL" | q >/dev/null & FIRST=$!
sleep 0.7
if SECOND=$(q -c "$CALL" 2>&1); then echo "FAIL: 둘 다 시작했다"; exit 1; fi
wait $FIRST
case "$SECOND" in *import_same_file*) ;; *) echo "FAIL: $SECOND"; exit 1;; esac
[ "$(q -c "select count(*) from imports where file_sha256 = 'same'")" = 1 ]
echo "import same file concurrency ok"
