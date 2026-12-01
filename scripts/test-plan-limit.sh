#!/bin/sh
# Free 연락처 1,000명 한도(잠금과 풀기) 시험. 로컬 QA DB(scripts/qa-local.sh up)에서만 돈다. 만든 워크스페이스는 끝에 지운다.
# 실행: sh scripts/test-plan-limit.sh
set -e
U=${QA_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}
case "$U" in *127.0.0.1*|*localhost*) ;; *) echo "로컬 DB 만 허용" >&2; exit 2;; esac
psql "$U" -q -v ON_ERROR_STOP=1 <<'SQL'
do $$ declare f uuid; p uuid; r text; begin
  insert into workspaces (slug, name) values ('test-plan-f', 'f') returning id into f;
  insert into workspaces (slug, name, plan) values ('test-plan-p', 'p', 'partner') returning id into p;
  insert into contacts (workspace_id, source, source_id) select f, 'quiry', 'c' || g from generate_series(1, 1000) g;
  assert (select count(*) from events where workspace_id = f and type = 'workspace.contact_limit_reached') = 1, '1000번째에서 도달 이벤트 한 줄';
  assert (select count(*) from events where workspace_id = f and type = 'contact.locked') = 0, '1000명까지는 잠금 이벤트 없음';
  assert (select contact_limit_notified_at from workspaces where id = f) is not null, 'notified_at 설정';
  -- 1001, 1002번째는 거절되지 않고 잠긴 채 들어온다
  insert into contacts (workspace_id, source, source_id) values (f, 'quiry', 'c1001'), (f, 'quiry', 'c1002');
  assert (select count(*) from contacts where workspace_id = f and locked_at is not null) = 2, '1001, 1002번째는 잠김';
  assert (select locked_at from contacts where workspace_id = f and source_id = 'c1') is null, '앞 1000명은 안 잠김';
  assert (select count(*) from events where workspace_id = f and type = 'contact.locked') = 2, '잠글 때마다 contact.locked 한 줄';
  assert (select count(*) from events where workspace_id = f and type = 'contact.locked' and payload ? 'name') = 0, 'payload 에 개인정보 없음';
  assert (select count(*) from events where workspace_id = f and type = 'workspace.contact_limit_reached') = 1, '도달 이벤트는 한 번만';
  -- 연락처 하나 삭제: 1001명이 되어 아직 빈 자리 없음
  delete from contacts where workspace_id = f and source_id = 'c3';
  assert (select count(*) from contacts where workspace_id = f and locked_at is not null) = 2, '1001명이면 그대로';
  delete from contacts where workspace_id = f and source_id = 'c4';
  assert (select count(*) from contacts where workspace_id = f and locked_at is not null) = 2, '1000명이면 그대로';
  -- 하나 더 삭제: 1000명 아래가 되어 가장 먼저 잠긴 1명만 풀림
  delete from contacts where workspace_id = f and source_id = 'c5';
  assert (select count(*) from contacts where workspace_id = f and locked_at is not null) = 1, '999명이 되면 1명만 풀림';
  -- c1001, c1002 는 같은 트랜잭션이라 locked_at 이 같아 어느 쪽이 풀리는지는 정해지지 않는다
  assert (select count(*) from contacts where workspace_id = f and source_id in ('c1001','c1002') and locked_at is null) = 1, '먼저 잠긴 쪽 1명이 풀림';
  assert (select count(*) from events where workspace_id = f and type = 'contact.unlocked' and payload->>'reason' = 'slot_freed') = 1, 'slot_freed 한 줄';
  -- 병합으로 줄어도 풀림
  update contacts set merged_into = (select id from contacts where workspace_id = f and source_id = 'c1') where workspace_id = f and source_id = 'c2';
  assert (select count(*) from contacts where workspace_id = f and locked_at is not null) = 0, '병합으로 빈 자리가 나면 풀림';
  -- partner 로 바꾸면 전부 풀림
  insert into contacts (workspace_id, source, source_id) values (f, 'quiry', 'c2001'), (f, 'quiry', 'c2002'), (f, 'quiry', 'c2003'), (f, 'quiry', 'c2004');
  assert (select count(*) from contacts where workspace_id = f and locked_at is not null) = 2, '다시 잠김';
  update workspaces set plan = 'partner' where id = f;
  assert (select count(*) from contacts where workspace_id = f and locked_at is not null) = 0, 'partner 전환 시 전부 풀림';
  assert (select count(*) from events where workspace_id = f and type = 'contact.unlocked' and payload->>'reason' = 'plan_changed') >= 2, 'plan_changed 한 줄씩';
  insert into contacts (workspace_id, source, source_id) select p, 'quiry', 'c' || g from generate_series(1, 1001) g;
  assert (select count(*) from contacts where workspace_id = p) = 1001, 'partner 1001명 통과';
  assert (select count(*) from contacts where workspace_id = p and locked_at is not null) = 0, 'partner 는 안 잠김';
  assert (select count(*) from events where workspace_id = p) = 0, 'partner 는 이벤트 없음';
  delete from workspaces where id in (f, p);
  raise notice 'ok';
end $$;
SQL
