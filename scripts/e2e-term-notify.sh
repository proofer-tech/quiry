#!/bin/sh
# 로컬 QA DB(scripts/qa-local.sh up)에 붙여 배포 알림을 끝까지 돌린다. 실제 메일은 보내지 않는다.
S() { (cd "${QA_DIR:-/tmp/quiry-qa}" && supabase status -o env 2>/dev/null | sed -n "s/^$1=\"\(.*\)\"/\1/p"); }
P=postgresql://postgres:postgres@127.0.0.1:54322/postgres
WS=$(psql $P -Atc "select id from workspaces where slug='proofer'")
ITEM=$(psql $P -Atc "select id from consent_items where workspace_id='$WS' and template_key='marketing_email'")
E2E_WS=$WS E2E_ITEM=$ITEM SUPABASE_URL=$(S API_URL) SUPABASE_SECRET_KEY=$(S SECRET_KEY) NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/e2e-term-notify.ts
