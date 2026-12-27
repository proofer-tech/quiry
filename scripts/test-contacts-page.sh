#!/bin/sh
# 고객 목록 DB 함수(contacts_page)가 TS 경로(contactsIndex)와 같은 결과를 주는지 로컬 QA DB 에서 비교한다. 실행: sh scripts/test-contacts-page.sh
# 자기 워크스페이스를 만들어 쓰고 지운다. QA DB(scripts/qa-local.sh up)가 꺼져 있으면 SKIP 이고 통과가 아니다.
set -e
ENV=$(cd "${QA_DIR:-/tmp/quiry-qa}" 2>/dev/null && supabase status -o env 2>/dev/null) || ENV=""
v() { printf '%s\n' "$ENV" | sed -n "s/^$1=\"\(.*\)\"/\1/p"; }
API=$(v API_URL); KEY=$(v SECRET_KEY); U=$(v DB_URL)
# status 의 포트가 실제와 다를 때가 있어(다른 스택과 겹쳐 밀린 경우) 컨테이너가 연 포트를 먼저 쓴다
port() { docker port "$1" "$2" 2>/dev/null | sed -n '1s/.*://p'; }
P=$(port supabase_kong_quiry-qa 8000/tcp); [ -z "$P" ] || API=http://127.0.0.1:$P
case "$API" in http://127.0.0.1:*) ;; *) echo "SKIP test-contacts-page: 로컬 QA DB 가 꺼져 있어요"; exit 0 ;; esac
sql() { psql "$U" -q -v ON_ERROR_STOP=1 -f scripts/test-contacts-page.sql -v step="$1"; }
sql clean
trap 'sql clean' EXIT
sql seed
SUPABASE_URL=$API SUPABASE_SECRET_KEY=$KEY NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-contacts-page.cts
