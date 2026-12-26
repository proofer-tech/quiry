#!/bin/sh
# 로컬 QA DB 에서 scripts/refund-quote.sql, refund-end.sql 을 시험한다. 시험 워크스페이스는 끝에 지운다. 실행: sh scripts/test-refund-end.sh
set -e
cd "$(dirname "$0")/.."
DB=${DB:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}
case "$DB" in *@127.0.0.1:*|*@localhost:*) ;; *) echo "로컬 DB 에서만 돌린다"; exit 1;; esac
q() { psql "$DB" -v ON_ERROR_STOP=1 -qAt -c "$1"; }
F=0
check() { if [ "$2" = "$3" ]; then echo "PASS $1: $3"; else echo "FAIL $1: 기대 $2, 실제 $3"; F=1; fi; }
mkws() { q "insert into workspaces (name, slug) values ('refund-test', 'refund-test-' || substr(md5(random()::text), 1, 10)) returning id"; }
state() { q "select plan || '|' || coalesce(billing_state,'-') || '|' || (plan_renews_at is null) || '|' || (pack_renews_at is null) || '|' || coalesce((select string_agg(pack, ',' order by pack) from workspace_app_packs where workspace_id = '$1'),'-') || '|' || credit_balance from workspaces where id = '$1'"; }
# within_7d | used | refund_won | base_won
quote() { psql "$DB" -qAt -F'|' -v pay="$1" -v packs="$2" -f scripts/refund-quote.sql | awk -F'|' '{print $10"|"$12"|"$14"|"$7}'; }
endit() { psql "$DB" -q -v pay="$1" -v packs="$2" -v dry="${3:-0}" -f scripts/refund-end.sql >/dev/null 2>/tmp/refund-end.err; }
B=$(mkws); P=$(mkws)
trap 'q "delete from credit_ledger where workspace_id in ('\''$B'\'','\''$P'\''); delete from credit_buckets where workspace_id in ('\''$B'\'','\''$P'\''); delete from payments where workspace_id in ('\''$B'\'','\''$P'\''); delete from workspaces where id in ('\''$B'\'','\''$P'\'')" >/dev/null' EXIT

# Business+: 결제 뒤 270,000 을 썼다
PB=$(q "insert into payments (workspace_id, kind, amount, vat, status, provider_ref, paid_at) values ('$B','subscription',42900,3900,'paid','rf-b-$B', now() - interval '1 hour') returning id")
q "select business_activate('$B'); update workspaces set plan_cancel_at = plan_renews_at where id = '$B'" >/dev/null
q "select consume_credit('$B','conversation', 3000, 'refund-test', 'b')" >/dev/null
check "business 계산(원 미만 올림)" "t|270000|31317|42900" "$(quote $PB)"
BEFORE=$(state $B); endit $PB "" 1; check "dry=1 은 그대로" "$BEFORE" "$(state $B)"
endit $PB; check "business 종료" "free|lapsed|true|true|-|0" "$(state $B)"
check "해지 예약도 지움" "t" "$(q "select plan_cancel_at is null from workspaces where id = '$B'")"
check "다음 결제 대상 아님" "0" "$(q "select count(*) from business_charge_due(now() + interval '2 months') where workspace_id = '$B'")"
endit $PB; check "두 번 돌려도 같음" "free|lapsed|true|true|-|0" "$(state $B)"
q "select business_activate('$B')" >/dev/null; check "같은 달 다시 켜면 이번 달 쓴 양을 뺀 만큼 채움" "730000" "$(q "select credit_balance from workspaces where id = '$B'")"

# 개별팩 둘(term, link)을 한 번에 결제하고 하나씩 환불
q "insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at, period) values ('$P','base',100000,100000, now() + interval '1 day', to_char(now() at time zone 'Asia/Seoul','YYYY-MM')); update workspaces set credit_balance = 100000 where id = '$P'" >/dev/null
# 결제 행은 app_pack_charge_begin 이 만드는 값과 같게 넣는다(begin 은 결제 동의 기록이 있어야 한다). 켜기는 실제 함수로 한다.
PP=$(q "insert into payments (workspace_id, kind, amount, vat, status, billing_cycle, pack_items, pack_mode, pack_supply, pack_credits) values ('$P','app_pack',21780,1980,'requested','packinit:test','[{\"pack\":\"link\",\"price\":9900},{\"pack\":\"term\",\"price\":9900}]','start',19800,500000) returning id"); q "select app_pack_charge_result('$PP','paid','rf-p-$P')" >/dev/null
check "개별팩 시작" "free|-|true|false|link,term|600000" "$(state $P)"
check "팩 하나 계산(안 썼으면 그 팩 값 전액)" "t|0|10890|10890" "$(quote $PP term)"
endit $PP term; check "term 만 종료" "free|-|true|false|link|350000" "$(state $P)"
check "다음 청구는 남은 팩 값만" "9900" "$(q "select sum(k.price_won) from workspace_app_packs a join app_packs k on k.code = a.pack where workspace_id = '$P'")"
endit $PP term; check "두 번 돌려도 같음" "free|-|true|false|link|350000" "$(state $P)"
if endit $PP chat; then R=통과; else R=거부; fi; check "결제에 없는 팩" "거부" "$R"
endit $PP link; check "남은 link 종료" "free|-|true|true|-|100000" "$(state $P)"
check "다음 결제 대상 아님" "0" "$(q "select count(*) from app_pack_charge_due(now() + interval '2 months') where workspace_id = '$P'")"
check "잔액 = 묶음 합" "t" "$(q "select w.credit_balance = (select sum(remaining) from credit_buckets where workspace_id = w.id) from workspaces w where id = '$P'")"
check "요청이 7일을 넘기면 0" "f|0|0|21780" "$(psql "$DB" -qAt -F'|' -v pay="$PP" -v at="$(q "select now() + interval '8 days'")" -f scripts/refund-quote.sql | awk -F'|' '{print $10"|"$12"|"$14"|"$7}')"
q "update payments set pack_mode = 'renew', pack_credits = null where id = '$PP'" >/dev/null
check "매달 결제는 요금표의 매달 크레딧" "500000" "$(psql "$DB" -qAt -F'|' -v pay="$PP" -f scripts/refund-quote.sql | awk -F'|' '{print $11}')"
# 일할(더하기) 결제는 쓴 양이 있으면 계산하지 않는다
q "update payments set pack_mode = 'add', pack_credits = 500000 where id = '$PP'; insert into credit_ledger (workspace_id, bucket_id, delta, reason, meter, ref_type, ref_id) select '$P', id, -1, 'consume', 'api', 'refund-test', 'add' from credit_buckets where workspace_id = '$P' and kind = 'base'" >/dev/null
check "일할 결제는 손으로" "t|1||21780" "$(quote $PP)"
q "insert into payments (workspace_id, kind, amount, vat, status, billing_cycle) values ('$P','app_pack',10890,990,'unknown','packrenew:test')" >/dev/null
if endit $PP; then R=통과; else R=거부; fi; check "결과 모르는 청구가 있으면" "거부" "$R"
exit $F
