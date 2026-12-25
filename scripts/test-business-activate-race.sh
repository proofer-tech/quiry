#!/bin/sh
# Business+ 시작: billPay 결과와 PayApp 통보가 동시에 또는 순서를 바꿔 와도 "남은 크레딧 + 100만"이 결제 한 건에 한 번만 더해지는지 본다(티켓 5faaf51f).
# 실행(저장소 루트): sh scripts/test-business-activate-race.sh   로컬 QA DB(기본 127.0.0.1:54322)에 마이그레이션을 적용하고(멱등) 시험 워크스페이스를 커밋했다가 끝에 지운다.
set -e
export PGPASSWORD=${PGPASSWORD:-postgres}
Q="psql -h ${PGHOST:-127.0.0.1} -p ${PGPORT:-54322} -U postgres -q -v ON_ERROR_STOP=1 -At postgres"
$Q -f supabase/migrations/20261225104000_app_pack_pay.sql >/dev/null 2>&1
$Q -f supabase/migrations/20261225110000_app_pack_renewal.sql >/dev/null 2>&1
$Q -f supabase/migrations/20261225112000_app_pack_notice_16_71.sql >/dev/null 2>&1
WS=00000000-0000-0000-0000-00000000b1
clean() { for i in 1 2 3 4 5 6; do W=${WS}0$i; $Q -c "delete from payapp_notices where raw->>'var1' like '$W%'; delete from credit_ledger where workspace_id='$W'; delete from payments where workspace_id='$W'; delete from credit_buckets where workspace_id='$W'; delete from business_consents where workspace_id='$W';" >/dev/null 2>&1 || true; $Q -c "delete from workspaces where id='$W'" >/dev/null 2>&1 || true; done; }
trap clean EXIT; clean
fail=0
# 케이스 1,4: 결과가 락을 쥐고 통보가 기다림. 2,5: 통보가 락을 쥐고 결과가 기다림. 3,6: 동시에. 1~3 은 남은 크레딧 없음, 4~6 은 남은 크레딧 30만이 있다.
for n in 1 2 3 4 5 6; do
  W=${WS}0$n
  $Q -c "insert into workspaces (id, slug, name, plan) values ('$W', 'brace-$n', 'r', 'free')" >/dev/null
  $Q -c "delete from credit_ledger where workspace_id='$W'; delete from credit_buckets where workspace_id='$W'; update workspaces set credit_balance = 0 where id='$W'" >/dev/null
  if [ $n -ge 4 ]; then $Q -c "insert into credit_buckets (workspace_id, kind, amount, remaining, expires_at) values ('$W', 'pack', 300000, 300000, now() + interval '1 year'); update workspaces set credit_balance = 300000 where id='$W'" >/dev/null; fi
  $Q -c "select business_consent_record('$W', gen_random_uuid(), 'v1')" >/dev/null
  PAY=$($Q -c "select (business_charge_begin('$W', 'init:2027-01-12', 42900))->>'id'")
  RES="select business_charge_result('$PAY', 'paid', 'BR$n')"
  NOT="select payapp_process(payapp_receive(jsonb_build_object('pay_state','4','var1','$W:business','price','42900','mul_no','BR$n'), true))"
  case $n in
    1|4) ( $Q -c "begin; $RES; select pg_sleep(1.2); commit;" >/dev/null & sleep 0.4; $Q -c "$NOT" >/dev/null; wait ) ;;
    2|5) ( $Q -c "begin; $NOT; select pg_sleep(1.2); commit;" >/dev/null & sleep 0.4; $Q -c "$RES" >/dev/null; wait ) ;;
    3|6) ( $Q -c "$RES" >/dev/null & $Q -c "$NOT" >/dev/null & wait ) ;;
  esac
  WANT=1000000; [ $n -ge 4 ] && WANT=1300000
  GOT=$($Q -c "select credit_balance || '/' || plan || '/' || (select count(*) from payments where workspace_id='$W') from workspaces where id='$W'")
  if [ "$GOT" = "$WANT/business/1" ]; then echo "ok 케이스 $n (잔액/플랜/결제 행 = $GOT)"; else echo "FAIL 케이스 $n: $GOT (want $WANT/business/1)"; fail=1; fi
done
exit $fail
