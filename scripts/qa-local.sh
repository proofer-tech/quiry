#!/bin/sh
# QA 용 로컬 DB(docker Supabase). 운영 .env.local 은 쓰지 않는다. 사용법은 README 의 "로컬 QA DB".
#   scripts/qa-local.sh up     DB 기동 + 운영 스키마 적재 + pgmq 큐 생성 + 시드
#   scripts/qa-local.sh dev    로컬 DB 에 붙여 3031 포트로 앱 실행
#   scripts/qa-local.sh down   중지
set -e
D=${QA_DIR:-/tmp/quiry-qa}
# 포트는 supabase 가 정한다(다른 프로젝트 스택과 겹치면 54421 등으로 밀린다). 기동 뒤 status 에서 읽는다
S() { (cd "${QA_DIR:-/tmp/quiry-qa}" && supabase status -o env 2>/dev/null | sed -n "s/^$1=\"\(.*\)\"/\1/p"); }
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
  U=$(S DB_URL)
  if [ "$(psql "$U" -Atc "select to_regclass('public.widgets')")" = "" ]; then psql "$U" -q -f schema.sql; fi
  # 덤프는 public 스키마만 담아서 pgmq 확장과 큐(events, jobs)를 따로 만든다. 운영에 모두 적용된 마이그레이션은 다시 적용하지 않는다
  psql "$U" -q -v ON_ERROR_STOP=1 -c "create extension if not exists pgmq" \
    -c "select pgmq.create(q) from unnest(array['events','jobs']) q where q not in (select queue_name from pgmq.list_queues())" >/dev/null
  # 운영에 아직 적용되지 않은 마이그레이션(모두 멱등). 운영에 적용되면 이 목록에서 지운다
  for m in 20261204100000_account_intros 20261204150000_faq_bot_reply 20261204160000_form_reserved_keys 20261204160001_form_submit_contact 20261206000000_links 20261227000000_import_chunk_alias 20261228010000_import_consent_ledger 20261228020000_import_apply 20261228030000_import_undo 20261228040000_import_limit_notice 20261228050000_contacts_page 20261228060000_send_pick 20261228070000_import_mail_off_history 20261228090000_import_sends 20261228100000_import_conv_key 20261228110000_send_list_page 20261228111000_import_resp_no_time 20261228120000_import_form 20261228130000_import_conv_preview 20261228140000_import_same_file 20270101020000_merge_external_id; do psql "$U" -q -v ON_ERROR_STOP=1 -f "$R/supabase/migrations/$m.sql"; done
  psql "$U" -q -f "$R/scripts/qa-seed.sql"
  echo "ok: $(S API_URL)"
  ;;
dev)
  cd "$R"
  A=$(S API_URL); P=$(S PUBLISHABLE_KEY); N=$(S ANON_KEY)
  [ -n "$A" ] || { echo "로컬 스택이 꺼져 있어요. 먼저 up"; exit 1; }
  SUPABASE_URL=$A NEXT_PUBLIC_SUPABASE_URL=$A SUPABASE_SECRET_KEY=$(S SECRET_KEY) \
  SUPABASE_PUBLISHABLE_KEY=$P NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$P \
  SUPABASE_ANON_KEY=$N NEXT_PUBLIC_SUPABASE_ANON_KEY=$N \
  PUBLIC_BASE_URL=http://localhost:3031 exec pnpm exec next dev -p 3031
  ;;
down) cd "${QA_DIR:-/tmp/quiry-qa}" && supabase stop ;;
*) echo "usage: $0 up|dev|down"; exit 1 ;;
esac
