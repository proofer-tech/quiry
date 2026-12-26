#!/bin/sh
# 개별팩 결제 동의는 결제 요청 한 번에만 쓴다(티켓 b6a6c477): 소진, 다른 묶음/금액/오래된 동의, 카드 등록 경유 규칙, 취소/빼기/유예 만료/카드 삭제 뒤 재청구 없음, 통보와 응답 순서, 동시 호출, Business+ 동의와 분리.
# 실행(저장소 루트): sh scripts/test-pack-consent-once.sh   로컬 QA DB(기본 127.0.0.1:54322)에 마이그레이션을 적용하고(멱등) 시험 워크스페이스를 만들었다가 끝에 지운다.
set -e
export PGPASSWORD=${PGPASSWORD:-postgres}
Q() { psql -h ${PGHOST:-127.0.0.1} -p ${PGPORT:-54322} -U postgres -q -v ON_ERROR_STOP=1 -At postgres "$@"; }
for f in 20261225104000_app_pack_pay 20261225110000_app_pack_renewal 20261225112000_app_pack_notice_16_71 20261225113000_business_consent_once 20261225120000_app_pack_consent_once; do Q -f supabase/migrations/$f.sql >/dev/null 2>&1; done
WS=00000000-0000-0000-0000-00000000d1
clean() { for i in 1 2 3 4 5 6 7 8; do W=${WS}0$i; Q -c "delete from payapp_notices where raw->>'var1' like '$W%'; delete from credit_ledger where workspace_id='$W'; delete from payments where workspace_id='$W'; delete from credit_buckets where workspace_id='$W'; delete from business_consents where workspace_id='$W'; delete from workspace_billing_cards where workspace_id='$W';" >/dev/null 2>&1 || true; Q -c "delete from workspaces where id='$W'" >/dev/null 2>&1 || true; done; }
trap clean EXIT; clean
fail=0
chk() { if [ "$2" = "$3" ]; then echo "ok $1"; else echo "FAIL $1: got '$2' want '$3'"; fail=1; fi; }
AMT=$(Q -c "select price_won + round(price_won * 0.1)::int from app_packs where code = 'term'")
OTH=$(Q -c "select price_won + round(price_won * 0.1)::int from app_packs where code = 'form'")
mk() { Q -c "insert into workspaces (id, slug, name, plan) values ('$1', 'pc-$2', 'c', 'free')" >/dev/null; }
card() { Q -c "insert into workspace_billing_cards (workspace_id, enc_bill, bill_no) values ('$1', 'x', 'b') on conflict (workspace_id) do update set updated_at = now()" >/dev/null; }
# consent <ws> <packs> <amount> [card_requested] -> id
consent() { Q -c "select app_pack_consent_record('$1', gen_random_uuid(), 'app-pack-monthly-2026-12-26-2', $2, $3, ${4:-false})"; }
# begin <ws> <packs> <amount> <consent> -> payment id or empty
begin() { Q -c "select coalesce((app_pack_charge_begin('$1', $2, $3, now(), nullif('$4','')::uuid))->>'id', '')"; }
used() { Q -c "select consumed_at is not null from business_consents where id = '$1'"; }

# 1 응답 먼저: 한 건 동의로 한 번만 청구, 소진, 같은 동의 재호출 거절
W=${WS}01; mk $W 1; card $W
C=$(consent $W "array['term']" $AMT)
P=$(begin $W "array['term']" $AMT $C); [ -n "$P" ] && echo "ok 1 동의 한 건으로 청구 행을 만든다" || { echo "FAIL 1"; fail=1; }
chk "1 청구 행을 만든 순간 동의 소진" "$(used $C)" "t"
Q -c "select app_pack_charge_result('$P', 'paid', 'MP1')" >/dev/null
chk "1 결제 뒤 같은 동의로 재호출(새로고침) 거절" "$(begin $W "array['term']" $AMT $C)" ""
chk "1 동의 증적 행은 남는다" "$(Q -c "select count(*) from business_consents where workspace_id='$W'")" "1"
# 전액 취소, 모두 빼기, 유예 만료, 카드 삭제 뒤에도 옛 동의로는 청구 없음
Q -c "update payments set status = 'cancelled' where id = '$P'; delete from workspace_app_packs where workspace_id='$W'; update workspaces set pack_renews_at = null where id='$W'" >/dev/null
chk "1 전액 취소와 모두 빼기 뒤 옛 동의로 청구 없음" "$(begin $W "array['term']" $AMT $C)$(begin $W "array['term']" $AMT $C)" ""
Q -c "delete from workspace_billing_cards where workspace_id='$W'" >/dev/null; card $W
chk "1 카드 삭제와 재등록 뒤 옛 동의로 청구 없음" "$(begin $W "array['term']" $AMT $C)" ""
chk "1 결제 행은 취소 한 줄뿐" "$(Q -c "select count(*) from payments where workspace_id='$W' and kind='app_pack'")" "1"
C2=$(consent $W "array['term']" $AMT)
P2=$(begin $W "array['term']" $AMT $C2); [ -n "$P2" ] && echo "ok 1 새로 동의하면 결제된다" || { echo "FAIL 1b"; fail=1; }
chk "1 새 동의를 만들면 남은 옛 동의는 소진" "$(Q -c "select count(*) from business_consents where workspace_id='$W' and consumed_at is null")" "0"

# 2 통보 먼저: 통보가 먼저 와도 소진은 청구 시작 때 이미 됐다
W=${WS}02; mk $W 2; card $W
C=$(consent $W "array['term']" $AMT); P=$(begin $W "array['term']" $AMT $C)
Q -c "select payapp_process(payapp_receive(jsonb_build_object('pay_state','4','var1','$W:apppack:$P','price','$AMT','mul_no','MP2'), true))" >/dev/null
Q -c "select app_pack_charge_result('$P', 'paid', 'MP2')" >/dev/null
chk "2 통보 먼저 뒤 응답은 한 번만 지급" "$(Q -c "select count(*) from credit_buckets where workspace_id='$W' and kind='grant'")" "1"
chk "2 통보 먼저 뒤 같은 동의 재호출 거절" "$(begin $W "array['term']" $AMT $C)" ""

# 3 실패한 결제: 같은 동의로 재시도하지 않는다, 새 동의로는 된다
W=${WS}03; mk $W 3; card $W
C=$(consent $W "array['term']" $AMT); P=$(begin $W "array['term']" $AMT $C)
Q -c "select app_pack_charge_result('$P', 'failed', null, '한도')" >/dev/null
chk "3 실패 뒤 같은 동의로 청구 없음" "$(begin $W "array['term']" $AMT $C)" ""
C=$(consent $W "array['term']" $AMT)
[ -n "$(begin $W "array['term']" $AMT $C)" ] && echo "ok 3 새 동의로 다시 누르면 청구" || { echo "FAIL 3"; fail=1; }
# 결과를 모르는 회차는 새 동의가 있어도 같은 회차라 다시 청구하지 않는다
W=${WS}04; mk $W 4; card $W
C=$(consent $W "array['term']" $AMT); P=$(begin $W "array['term']" $AMT $C)
Q -c "select app_pack_charge_result('$P', 'unknown', null, 'net')" >/dev/null
C=$(consent $W "array['term']" $AMT)
chk "3 결과 모름 회차는 새 동의로도 같은 날 다시 청구하지 않는다" "$(begin $W "array['term']" $AMT $C)" ""

# 5 동의 검증: 다른 묶음, 다른 금액, 오래된 동의, 다른 워크스페이스 동의, 동의 없음
W=${WS}05; mk $W 5; card $W
C=$(consent $W "array['term']" $AMT)
chk "5 다른 팩 묶음으로는 청구 없음" "$(begin $W "array['form']" $OTH $C)" ""
chk "5 화면 금액과 요금표가 다르면 청구 없음" "$(begin $W "array['term']" $((AMT+1)) $C)" ""
Q -c "update business_consents set pack_amount = pack_amount + 1 where id='$C'" >/dev/null
chk "5 동의한 금액과 다르면 청구 없음" "$(begin $W "array['term']" $AMT $C)" ""
Q -c "update business_consents set pack_amount = pack_amount - 1, consented_at = now() - interval '31 minutes' where id='$C'" >/dev/null
chk "5 오래된 동의로는 청구 없음" "$(begin $W "array['term']" $AMT $C)" ""
chk "5 동의 없이는 청구 없음" "$(begin $W "array['term']" $AMT '')" ""
chk "5 다른 워크스페이스 동의로는 청구 없음" "$(begin $W "array['term']" $AMT $(consent ${WS}01 "array['term']" $AMT))" ""
chk "5 Business+ 동의 조회는 개별팩 동의를 세지 않는다" "$(Q -c "select business_consent_get('$W')")" "f"
Q -c "select business_consent_record('$W', gen_random_uuid(), 'business-monthly-2026-12-26-2')" >/dev/null
Q -c "select business_charge_begin('$W', 'init:2027-01-12', 42900)" >/dev/null
chk "5 Business+ 첫 결제 요청이 개별팩 동의를 소진하지 않는다" "$(Q -c "select count(*) from business_consents where workspace_id='$W' and pack_items is not null and consumed_at is null")" "1"

# 6 카드 등록을 거친 동의: 카드가 그 시작 뒤에 등록돼야 하고, 다른 경로가 등록을 시작하면 무효
W=${WS}06; mk $W 6
C=$(consent $W "array['term']" $AMT true)
chk "6 카드 없이 등록만 시작한 동의로는 청구 없음" "$(begin $W "array['term']" $AMT $C)" ""
card $W
[ -n "$(begin $W "array['term']" $AMT $C)" ] && echo "ok 6 등록이 끝나면 그 동의로 한 번 청구" || { echo "FAIL 6"; fail=1; }
W=${WS}07; mk $W 7; card $W
Q -c "update workspace_billing_cards set updated_at = now() - interval '1 hour' where workspace_id='$W'" >/dev/null
C=$(consent $W "array['term']" $AMT true)
chk "6 동의 전에 있던 카드만 있으면 청구 없음(다른 곳에서 등록한 경우)" "$(begin $W "array['term']" $AMT $C)" ""
C=$(consent $W "array['term']" $AMT true); card $W
Q -c "select app_pack_consent_void('$W')" >/dev/null
chk "6 다른 경로가 카드 등록을 시작하면 동의 무효" "$(begin $W "array['term']" $AMT $C)" ""

# 8 동시에 두 탭: 한 번만
W=${WS}08; mk $W 8; card $W
C=$(consent $W "array['term']" $AMT)
( Q -c "select app_pack_charge_begin('$W', array['term'], null, now(), '$C')" >/dev/null & Q -c "select app_pack_charge_begin('$W', array['term'], null, now(), '$C')" >/dev/null & wait )
chk "8 두 탭이 동시에 불러도 청구 행 하나" "$(Q -c "select count(*) from payments where workspace_id='$W' and kind='app_pack'")" "1"
exit $fail
