#!/bin/sh
# Free 연락처 1,000명 한도 시험. 로컬 QA DB(scripts/qa-local.sh up)에서만 돈다. 만든 워크스페이스는 끝에 지운다.
# 실행: sh scripts/test-plan-limit.sh
set -e
U=${QA_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}
case "$U" in *127.0.0.1*|*localhost*) ;; *) echo "로컬 DB 만 허용" >&2; exit 2;; esac
psql "$U" -q -v ON_ERROR_STOP=1 <<'SQL'
do $$ declare f uuid; p uuid; r text; q0 bigint; q1 bigint; begin
  insert into workspaces (slug, name) values ('test-plan-f', 'f') returning id into f;
  insert into workspaces (slug, name, plan) values ('test-plan-p', 'p', 'partner') returning id into p;
  perform pgmq.create('jobs') where not exists (select 1 from pgmq.list_queues() where queue_name = 'jobs'); -- 로컬 DB 에 큐가 없을 수 있다
  select count(*) into q0 from pgmq.q_jobs;
  insert into contacts (workspace_id, source, source_id) select f, 'quiry', 'c' || g from generate_series(1, 1000) g;
  select count(*) into q1 from pgmq.q_jobs;
  assert q1 = q0 + 1, 'free 1000번째에서 알림 잡이 한 번 들어가야 함';
  assert (select contact_limit_notified_at from workspaces where id = f) is not null, 'notified_at 설정';
  begin insert into contacts (workspace_id, source, source_id) values (f, 'quiry', 'c1001'); r := 'accepted';
  exception when others then r := sqlerrm; end;
  assert r = 'contact_limit_reached', 'free 1001번째 거절: ' || r;
  assert (select count(*) from contacts where workspace_id = f) = 1000, '거절 뒤 1000명 유지';
  update contacts set merged_into = (select id from contacts where workspace_id = f and source_id = 'c1') where workspace_id = f and source_id = 'c2';
  insert into contacts (workspace_id, source, source_id) values (f, 'quiry', 'c1001'); -- 병합으로 빈 자리는 다시 쓴다
  select count(*) into q0 from pgmq.q_jobs;
  insert into contacts (workspace_id, source, source_id) select p, 'quiry', 'c' || g from generate_series(1, 1001) g;
  assert (select count(*) from contacts where workspace_id = p) = 1001, 'partner 1001명 통과';
  assert (select count(*) from pgmq.q_jobs) = q0, 'partner 는 알림 없음';
  delete from workspaces where id in (f, p);
  raise notice 'ok';
end $$;
SQL
