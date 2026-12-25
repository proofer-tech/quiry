#!/bin/sh
# Business+ 시작 동의는 첫 결제 한 번에만 쓴다(티켓 0c4a1aa5): 응답 먼저, 통보 먼저, 전액 취소 뒤 재청구 없음, 새 동의로 재시작(취소, 해지, 유예 만료), merged 회차 보존, 동시 시작.
# 실행(저장소 루트): sh scripts/test-business-consent-once.sh   로컬 QA DB(기본 127.0.0.1:54322)에 마이그레이션을 적용하고(멱등) 시험 워크스페이스를 만들었다가 끝에 지운다.
set -e
export PGPASSWORD=${PGPASSWORD:-postgres}
Q() { psql -h ${PGHOST:-127.0.0.1} -p ${PGPORT:-54322} -U postgres -q -v ON_ERROR_STOP=1 -At postgres "$@"; }
for f in 20261225104000_app_pack_pay 20261225110000_app_pack_renewal 20261225113000_business_consent_once; do Q -f supabase/migrations/$f.sql >/dev/null 2>&1; done
WS=00000000-0000-0000-0000-00000000c1
clean() { for i in 1 2 3 4 5 6; do W=${WS}0$i; Q -c "delete from payapp_notices where raw->>'var1' like '$W%'; delete from payment_cancels where payment_id in (select id from payments where workspace_id='$W'); delete from credit_ledger where workspace_id='$W'; delete from payments where workspace_id='$W'; delete from credit_buckets where workspace_id='$W'; delete from business_consents where workspace_id='$W';" >/dev/null 2>&1 || true; Q -c "delete from workspaces where id='$W'" >/dev/null 2>&1 || true; done; }
trap clean EXIT; clean
fail=0
chk() { if [ "$2" = "$3" ]; then echo "ok $1"; else echo "FAIL $1: got '$2' want '$3'"; fail=1; fi; }
mk() { Q -c "insert into workspaces (id, slug, name, plan) values ('$1', 'cons-$2', 'c', 'free')" >/dev/null; }
consent() { Q -c "select business_consent_record('$1', gen_random_uuid(), 'v1')" >/dev/null; }
begin() { Q -c "select coalesce((business_charge_begin('$1', '$2', 42900))->>'id', '')"; }
notice() { Q -c "select payapp_process(payapp_receive(jsonb_build_object('pay_state','4','var1','$1:business','price','42900','mul_no','$2'), true))" >/dev/null; }
cancel() { Q -c "select payapp_process(payapp_receive(jsonb_build_object('pay_state','9','var1','$1:business','price','42900','mul_no','X$2','orig_mul_no','$2'), true))" >/dev/null; }

# 1 응답 먼저 -> 전액 취소 -> 다시 시작
W=${WS}01; mk $W 1; consent $W
P=$(begin $W init:2027-01-12); [ -n "$P" ] && echo "ok 1 첫 시작은 청구 행을 만든다" || { echo "FAIL 1"; fail=1; }
Q -c "select business_charge_result('$P', 'paid', 'M1')" >/dev/null
chk "1 결제 뒤 동의 소진" "$(Q -c "select business_consent_get('$W')")" "f"
cancel $W M1
chk "1 전액 취소로 free" "$(Q -c "select plan from workspaces where id='$W'")" "free"
chk "1 취소 뒤 같은 동의로는 청구 안 함" "$(begin $W init:2027-01-12)$(begin $W init:2027-01-13)" ""
chk "1 동의 증적 행은 남는다" "$(Q -c "select count(*) from business_consents where workspace_id='$W'")" "1"
chk "1 결제 행은 취소 한 줄뿐" "$(Q -c "select count(*) || '/' || max(status) from payments where workspace_id='$W' and kind='subscription'")" "1/cancelled"
consent $W
P=$(begin $W init:2027-01-14); [ -n "$P" ] && echo "ok 1 새로 동의하면(취소 뒤) 다시 첫 결제" || { echo "FAIL 1b"; fail=1; }

# 2 통보 먼저 -> 응답(merged) -> 전액 취소 -> 다시 시작, 회차 보존
W=${WS}02; mk $W 2; consent $W
P=$(begin $W init:2027-01-12)
notice $W M2
chk "2 통보 먼저에도 동의 소진" "$(Q -c "select business_consent_get('$W')")" "f"
chk "2 응답이 나중이면 merged" "$(Q -c "select business_charge_result('$P', 'paid', 'M2')")" "merged"
chk "2 결제 행 한 줄에 회차가 남는다" "$(Q -c "select count(*) || '/' || max(billing_cycle) || '/' || max(status) from payments where workspace_id='$W' and kind='subscription'")" "1/init:2027-01-12/paid"
chk "2 크레딧은 한 번만" "$(Q -c "select credit_balance from workspaces where id='$W'")" "1000000"
cancel $W M2
chk "2 취소 뒤 같은 동의로는 청구 안 함" "$(begin $W init:2027-01-12)$(begin $W init:2027-01-13)" ""

# 3 해지 뒤 새 동의
W=${WS}03; mk $W 3; consent $W
P=$(begin $W init:2027-01-12); Q -c "select business_charge_result('$P', 'paid', 'M3')" >/dev/null
Q -c "select business_cancel_schedule('$W', gen_random_uuid()); select business_cancel_expire(now() + interval '40 days')" >/dev/null
chk "3 해지 만료로 free" "$(Q -c "select plan from workspaces where id='$W'")" "free"
chk "3 옛 동의로는 청구 안 함" "$(begin $W init:2027-02-20)" ""
consent $W; P=$(begin $W init:2027-02-21); [ -n "$P" ] && echo "ok 3 새로 동의하면(해지 뒤) 다시 첫 결제" || { echo "FAIL 3"; fail=1; }

# 4 유예 만료 뒤 새 동의
W=${WS}04; mk $W 4; consent $W
P=$(begin $W init:2027-01-12); Q -c "select business_charge_result('$P', 'paid', 'M4')" >/dev/null
Q -c "select business_payment_failed('$W'); select credit_billing_expire(now() + interval '8 days')" >/dev/null
chk "4 유예 만료로 free" "$(Q -c "select plan from workspaces where id='$W'")" "free"
chk "4 옛 동의로는 청구 안 함" "$(begin $W init:2027-02-20)" ""
consent $W; P=$(begin $W init:2027-02-21); [ -n "$P" ] && echo "ok 4 새로 동의하면(유예 만료 뒤) 다시 첫 결제" || { echo "FAIL 4"; fail=1; }

# 6 전액 취소 뒤 카드 삭제, 카드 재등록, 새로고침과 여러 탭(옛 앱 코드는 동의 확인 없이 business_charge_begin 을 바로 부른다): 새 동의 전에는 모두 거절
W=${WS}06; mk $W 6; consent $W
Q -c "insert into workspace_billing_cards (workspace_id, enc_bill, bill_no) values ('$W', 'enc', 'bn6')" >/dev/null
P=$(begin $W init:2027-01-12); Q -c "select business_charge_result('$P', 'paid', 'M6')" >/dev/null
cancel $W M6
Q -c "select billing_card_delete('$W', gen_random_uuid())" >/dev/null
chk "6 취소와 카드 삭제 뒤 새로고침(같은 날, 다음 날)" "$(begin $W init:2027-01-12)$(begin $W init:2027-01-13)" ""
Q -c "insert into workspace_billing_cards (workspace_id, enc_bill, bill_no) values ('$W', 'enc', 'bn6b')" >/dev/null
( R1=$(begin $W init:2027-01-14) & R2=$(begin $W init:2027-01-15) & R3=$(begin $W init:2027-01-12) & wait )
chk "6 카드를 다시 등록해도 여러 탭 모두 거절" "$(Q -c "select count(*) from payments where workspace_id='$W' and billing_cycle like 'init:%' and status in ('requested', 'unknown')")" "0"
chk "6 동의 조회도 거절(옛 화면 새로고침)" "$(Q -c "select business_consent_get('$W')")" "f"
consent $W; [ -n "$(begin $W init:2027-01-16)" ] && echo "ok 6 새로 동의하면 다시 첫 결제" || { echo "FAIL 6"; fail=1; }

# 5 동시 시작: 두 요청이 같이 와도 청구 행은 하나(회차 날짜가 달라도)
W=${WS}05; mk $W 5; consent $W
( Q -c "select business_charge_begin('$W', 'init:2027-03-01', 42900)" >/dev/null & Q -c "select business_charge_begin('$W', 'init:2027-03-02', 42900)" >/dev/null & Q -c "select business_charge_begin('$W', 'init:2027-03-01', 42900)" >/dev/null & wait )
chk "5 동시 시작에도 청구 행은 하나" "$(Q -c "select count(*) from payments where workspace_id='$W' and billing_cycle like 'init:%'")" "1"
exit $fail
