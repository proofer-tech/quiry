#!/bin/sh
# 개별팩 결제: billPay 결과와 PayApp 통보가 동시에 또는 순서를 바꿔 와도 팩 켜기와 크레딧 지급이 결제 한 건에 한 번인지 본다(티켓 e8ecffe4).
# 실행(저장소 루트): sh scripts/test-app-pack-race.sh   로컬 QA DB(기본 127.0.0.1:54322)에 마이그레이션을 적용하고(멱등) 시험 워크스페이스를 커밋했다가 끝에 지운다.
set -e
export PGPASSWORD=${PGPASSWORD:-postgres}
Q="psql -h ${PGHOST:-127.0.0.1} -p ${PGPORT:-54322} -U postgres -q -v ON_ERROR_STOP=1 -At postgres"
$Q -f supabase/migrations/20261225104000_app_pack_pay.sql >/dev/null
$Q -f supabase/migrations/20261225110000_app_pack_renewal.sql >/dev/null 2>&1
$Q -f supabase/migrations/20261225112000_app_pack_notice_16_71.sql >/dev/null 2>&1
$Q -f supabase/migrations/20261225113000_business_consent_once.sql >/dev/null 2>&1
$Q -f supabase/migrations/20261225120000_app_pack_consent_once.sql >/dev/null 2>&1
WS=00000000-0000-0000-0000-00000000f1
clean() { for i in 1 2 3 4 5 6; do W=${WS}0$i; $Q -c "delete from payapp_notices where raw->>'var1' like '$W%'; delete from credit_ledger where workspace_id='$W'; delete from credit_buckets where workspace_id='$W'; delete from business_consents where workspace_id='$W';" >/dev/null 2>&1 || true; $Q -c "delete from workspaces where id='$W'" >/dev/null 2>&1 || true; done; }
trap clean EXIT; clean
fail=0
# 케이스 1~6: 1 결과 먼저 잡고 통보가 기다림, 2 통보 먼저 잡고 결과가 기다림, 3 동시에 둘 다
for n in 1 2 3 4 5 6; do
  W=${WS}0$n
  $Q -c "insert into workspaces (id, slug, name, plan) values ('$W', 'race-$n', 'r', 'free')" >/dev/null
  AMTC=$($Q -c "select price_won + round(price_won * 0.1)::int from app_packs where code = 'term'")
  CON=$($Q -c "select app_pack_consent_record('$W', gen_random_uuid(), 'app-pack-monthly-2026-12-26-2', array['term'], $AMTC)")
  PAY=$($Q -c "select (app_pack_charge_begin('$W', array['term'], null, now(), '$CON'))->>'id'")
  AMT=$($Q -c "select amount from payments where id = '$PAY'")
  RES="select app_pack_charge_result('$PAY', 'paid', 'MR$n')"
  NOT="select payapp_process(payapp_receive(jsonb_build_object('pay_state','4','var1','$W:apppack:$PAY','price','$AMT','mul_no','MR$n'), true))"
  case $n in
    1|4) ( $Q -c "begin; $RES; select pg_sleep(1.2); commit;" >/dev/null & sleep 0.4; $Q -c "$NOT" >/dev/null; wait ) ;;
    2|5) ( $Q -c "begin; $NOT; select pg_sleep(1.2); commit;" >/dev/null & sleep 0.4; $Q -c "$RES" >/dev/null; wait ) ;;
    3|6) ( $Q -c "$RES" >/dev/null & $Q -c "$NOT" >/dev/null & wait ) ;;
  esac
  GOT=$($Q -c "select credit_balance || '/' || (select count(*) from credit_buckets where workspace_id='$W' and kind='grant') || '/' || (select count(*) from workspace_app_packs where workspace_id='$W') || '/' || (select count(*) from payments where workspace_id='$W') from workspaces where id='$W'")
  if [ "$GOT" = "250000/1/1/1" ]; then echo "ok 케이스 $n (잔액/지급 묶음/켜진 팩/결제 행 = $GOT)"; else echo "FAIL 케이스 $n: $GOT (want 250000/1/1/1)"; fail=1; fi
done
exit $fail
