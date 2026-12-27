#!/bin/sh
# 임시 postgres 로 설문 가져오기의 기록, 되돌리기, 이벤트(20261228120000)를 시험한다. 실행: sh scripts/test-import-form.sh (postgres 17 필요)
set -e
export LC_ALL=en_US.UTF-8
# 뒤 마이그레이션이 같은 함수나 제약을 다시 만들면서 설문 갈래를 지우지 않았는지 본다
for d in 'function public.import_perm(' 'function public.cmd_import_undo(p_' 'function public.import_undo_check(' 'constraint imports_kind_check check'; do
  f=$(grep -lF "$d" supabase/migrations/*.sql | tail -1)
  grep -A40 -F "$d" "$f" | grep -q "'form'" || { echo "$f: '$d' 에 설문(form) 갈래가 없어요"; exit 1; }
done
D=$(mktemp -d /tmp/pgif.XXXXXX); P=${PGPORT_TEST:-54998}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
sed '/^-- 비교용 상태/,$d' scripts/test-import-undo.sql > "$D/schema.sql"
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 -f "$D/schema.sql" -f scripts/test-import-form.sql postgres
