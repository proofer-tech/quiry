#!/bin/sh
# 고객 번호(external_id)가 한쪽에만 있는 고객의 병합을 로컬 QA DB 의 실제 스키마에서 시험한다. 실행: sh scripts/test-merge-external-id.sh
# 트랜잭션 안에서 마이그레이션과 시험을 돌리고 되돌리므로 남는 것이 없다. QA DB(scripts/qa-local.sh up)가 꺼져 있으면 SKIP 이고 통과가 아니다.
# DB 에 있는 정의 그대로 보려면 MIGRATION=/dev/null 을 준다
set -e
U=${DB:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}
psql "$U" -Atqc "select 1" >/dev/null 2>&1 || { echo "SKIP test-merge-external-id: 로컬 QA DB 가 꺼져 있어요"; exit 0; }
psql "$U" -X -q -v ON_ERROR_STOP=1 -v migration="${MIGRATION:-supabase/migrations/20270101020000_merge_external_id.sql}" -f scripts/test-merge-external-id.sql
