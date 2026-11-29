#!/bin/sh
# QA 용 로컬 DB(docker Supabase). 운영 .env.local 은 쓰지 않는다. 사용법은 README 의 "로컬 QA DB".
#   scripts/qa-local.sh up     DB 기동 + 운영 스키마 적재 + 미적용 마이그레이션 적용 + 시드
#   scripts/qa-local.sh dev    로컬 DB 에 붙여 3031 포트로 앱 실행
#   scripts/qa-local.sh down   중지
set -e
D=${QA_DIR:-/tmp/quiry-qa}
U=postgresql://postgres:postgres@127.0.0.1:54322/postgres
R=$(cd "$(dirname "$0")/.." && pwd)
case "$1" in
up)
  mkdir -p "$D" && cd "$D"
  [ -d supabase ] || supabase init >/dev/null
  if [ ! -f schema.sql ]; then
    # 기초 스키마는 저장소에 없다. 운영 스키마만 읽어 온다(읽기 전용, 데이터 없음). supabase login 필요
    supabase link --project-ref byusdweoiukgmlopvcrw >/dev/null
    supabase db dump --linked -f schema.sql
    rm -rf supabase/.temp
  fi
  supabase start -x studio,imgproxy,edge-runtime,vector,logflare,mailpit
  if [ "$(psql "$U" -Atc "select to_regclass('public.widgets')")" = "" ]; then psql "$U" -q -f schema.sql; fi
  for m in "$R"/supabase/migrations/2026112914*.sql "$R"/supabase/migrations/2026112915*.sql "$R"/supabase/migrations/2026112916*.sql; do
    psql "$U" -q -v ON_ERROR_STOP=1 -f "$m" >/dev/null
  done
  psql "$U" -q -f "$R/scripts/qa-seed.sql"
  echo "ok: http://127.0.0.1:54321"
  ;;
dev)
  cd "$R"
  K=$(cd "${QA_DIR:-/tmp/quiry-qa}" && supabase status -o env | sed -n 's/^SECRET_KEY="\(.*\)"/\1/p')
  SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=$K PUBLIC_BASE_URL=http://localhost:3031 exec pnpm exec next dev -p 3031
  ;;
down) cd "${QA_DIR:-/tmp/quiry-qa}" && supabase stop ;;
*) echo "usage: $0 up|dev|down"; exit 1 ;;
esac
