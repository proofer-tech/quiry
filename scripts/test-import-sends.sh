#!/bin/sh
# 임시 postgres 로 지난 발송 가져오기(20261228090000)를 시험한다. 실행: sh scripts/test-import-sends.sh (postgres 17 필요)
set -e
export LC_ALL=en_US.UTF-8
# 뒤 마이그레이션이 같은 함수나 제약을 다시 만들면서 발송 갈래를 지우지 않았는지 본다
for d in 'function public.import_perm(' 'function public.cmd_import_undo(p_' 'constraint imports_kind_check check'; do
  f=$(grep -lF "$d" supabase/migrations/*.sql | tail -1)
  grep -A40 -F "$d" "$f" | grep -q "'sends'" || { echo "$f: '$d' 에 발송(sends) 갈래가 없어요"; exit 1; }
done
D=$(mktemp -d /tmp/pgis.XXXXXX); P=${PGPORT_TEST:-54997}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
Q() { "$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 "$@" postgres; }
sed '/^-- 비교용 상태/,$d' scripts/test-import-undo.sql > "$D/schema.sql"
Q -f "$D/schema.sql" -f scripts/test-import-sends.sql
# 같은 파일을 동시에 두 번 반영한다. 앞의 것이 커밋하기 전에 뒤의 것이 시작한다
C="select cmd_import_sends('00000000-0000-0000-0000-0000000000bb', '00000000-0000-0000-0000-0000000000aa', 'c.csv', '[{\"subject\":\"동시\",\"date\":\"2026-01-01\"},{\"subject\":\"동시\",\"date\":\"2026-01-01\"}]')"
Q -c "begin" -c "$C" -c "select pg_sleep(2)" -c "commit" >/dev/null &
sleep 0.7
Q -c "$C" >/dev/null
wait $!
n=$(Q -Atc "select count(*) from sends where workspace_id = '00000000-0000-0000-0000-0000000000aa'")
[ "$n" = 2 ] || { echo "동시 반영: 발송 2개여야 하는데 $n 개"; exit 1; }
echo "import sends concurrency ok"
