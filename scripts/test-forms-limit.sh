#!/bin/zsh
# 설문 한도 SQL 검증. 임시 postgres 에 기초 테이블 뼈대를 만들고 마이그레이션 둘을 적용해 세 경우를 확인한다.
# 사용: bash scripts/test-forms-limit.sh (postgresql@17 필요). 실패하면 0 이 아닌 값으로 끝난다.
set -e
export LC_ALL=en_US.UTF-8
B=/opt/homebrew/opt/postgresql@17/bin; D=$(mktemp -d /tmp/pgf.XXXX)
trap '$B/pg_ctl -D $D/d stop >/dev/null 2>&1; rm -rf $D' EXIT
$B/initdb -D $D/d -U postgres --locale=en_US.UTF-8 >/dev/null 2>&1
$B/pg_ctl -D $D/d -o "-p 55433 -k $D" -l $D/log start -w >/dev/null
M=supabase/migrations
{
cat <<'SQL'
create role authenticated; create role anon; create role service_role;
create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table workspaces(id uuid primary key default gen_random_uuid(), owner_account_id uuid, plan text not null default 'free');
create table widgets(id uuid primary key default gen_random_uuid(), workspace_id uuid);
create table contacts(id uuid primary key default gen_random_uuid(), workspace_id uuid);
create table conversations(id uuid primary key default gen_random_uuid(), workspace_id uuid, widget_id uuid, contact_id uuid);
create function account_has_site_permission(uuid, uuid, uuid, text[]) returns boolean language sql as $$ select false $$;
create table events(id bigserial primary key, workspace_id uuid, type text, aggregate_id uuid, actor jsonb, payload jsonb);
create function emit_event(p_ws uuid, p_type text, p_agg_type text, p_agg_id uuid, p_actor jsonb, p_payload jsonb) returns void language sql as $$ insert into events(workspace_id, type, aggregate_id, actor, payload) values (p_ws, p_type, p_agg_id, p_actor, p_payload) $$;
create function contacts_unlock(uuid, text) returns void language sql as $$ select $$;
create function workspaces_keep_sync(uuid) returns void language sql as $$ select $$;
create function webhooks_plan_sync(uuid) returns void language sql as $$ select $$;
SQL
cat $M/20261204010000_forms.sql $M/20261204020001_forms_plan_limit.sql $M/20261204070000_forms_lock_events.sql
cat <<'SQL'
create trigger ws_plan after update of plan on workspaces for each row execute function workspaces_unlock_trg();
insert into workspaces(id, plan) values ('00000000-0000-0000-0000-0000000000a1', 'free');
insert into widgets values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1');
\set ON_ERROR_STOP 0
-- 1) Free: 보관한 설문 1개가 있어도 둘째 insert 는 거절
insert into forms(workspace_id, widget_id, title, status) values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1','a','archived');
insert into forms(workspace_id, widget_id, title) values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1','b');
\set ON_ERROR_STOP 1
select 'case1 rows (기대 1)' as t, count(*) from forms;
-- 2) Partner 로 3개 만든 뒤 Free 로 바꾸면 가장 먼저 만든 것만 잠김 아님
delete from forms;
update workspaces set plan = 'partner';
insert into forms(workspace_id, widget_id, title, created_at, status) values
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1','f1', now()-interval '3 day', 'open'),
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1','f2', now()-interval '2 day', 'closed'),
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1','f3', now()-interval '1 day', 'open');
update workspaces set plan = 'free';
select 'case2 (기대 f1 open, f2 locked, f3 locked)' as t, string_agg(title||' '||status, ', ' order by title) from forms;
-- 3) 다시 Partner 로 바꾸면 원래 상태
update workspaces set plan = 'partner';
select 'case3 (기대 f1 open, f2 closed, f3 open)' as t, string_agg(title||' '||status, ', ' order by title) from forms;
-- 4) 이벤트: 잠금 전환 설문마다 form.locked 한 번(중복 동기화에도 그대로), 해제 전환마다 form.unlocked 한 번
delete from events;
select 'ev1 (기대 locked 0)' as t, count(*) from events where type = 'form.locked';
update workspaces set plan = 'free';
select 'ev2 (기대 locked 2, system, free_limit, 이전 상태 closed/open)' as t, count(*), string_agg(distinct actor->>'type', ','), string_agg(distinct payload->>'reason', ','), string_agg(payload->>'previous_status', ',' order by payload->>'previous_status') from events where type = 'form.locked';
select forms_plan_sync('00000000-0000-0000-0000-0000000000a1');
select 'ev3 (기대 locked 2 유지)' as t, count(*) from events where type = 'form.locked';
update workspaces set plan = 'partner';
select 'ev4 (기대 unlocked 2, system, plan_changed)' as t, count(*), string_agg(distinct actor->>'type', ','), string_agg(distinct payload->>'reason', ',') from events where type = 'form.unlocked';
select forms_plan_sync('00000000-0000-0000-0000-0000000000a1');
select 'ev5 (기대 unlocked 2 유지)' as t, count(*) from events where type = 'form.unlocked';
-- 5) 손으로 하는 상태 변경은 form.locked, form.unlocked 를 내지 않는다
update forms set status = 'closed' where title = 'f1';
update forms set status = 'open' where title = 'f1';
select 'ev6 (기대 locked 2, unlocked 2)' as t, count(*) filter (where type = 'form.locked'), count(*) filter (where type = 'form.unlocked') from events;
SQL
} > $D/t.sql
OUT=$(/opt/homebrew/bin/psql -h $D -p 55433 -U postgres -q -t -A -f $D/t.sql 2>&1 | grep -v NOTICE)
echo "$OUT"
echo "$OUT" | grep -q 'form_limit' || { echo FAIL: 거절 없음; exit 1; }
echo "$OUT" | grep -q 'case1 rows (기대 1)|1' || { echo FAIL case1; exit 1; }
echo "$OUT" | grep -q 'f1 open, f2 locked, f3 locked' || { echo FAIL case2; exit 1; }
echo "$OUT" | grep -q 'f1 open, f2 closed, f3 open' || { echo FAIL case3; exit 1; }
echo "$OUT" | grep -q 'ev1 (기대 locked 0)|0' || { echo FAIL ev1; exit 1; }
echo "$OUT" | grep -q '^ev2.*|2|system|free_limit|closed,open$' || { echo FAIL ev2; exit 1; }
echo "$OUT" | grep -q 'ev3 (기대 locked 2 유지)|2' || { echo FAIL ev3; exit 1; }
echo "$OUT" | grep -q '^ev4.*|2|system|plan_changed$' || { echo FAIL ev4; exit 1; }
echo "$OUT" | grep -q 'ev5 (기대 unlocked 2 유지)|2' || { echo FAIL ev5; exit 1; }
echo "$OUT" | grep -q '^ev6.*|2|2$' || { echo FAIL ev6; exit 1; }
echo PASS
