#!/bin/sh
# 실제 스키마(로컬 QA DB)에서 20270102100000 을 시험한다. 트랜잭션 안에서 적용하고 rollback 해 아무것도 남기지 않는다.
# 실행: sh scripts/test-consent-legal.sh (scripts/qa-local.sh up 으로 띄운 DB 필요)
set -e
U=${QA_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}
psql "$U" -q -v ON_ERROR_STOP=1 -f scripts/test-consent-legal.sql
