#!/bin/sh
# 임시 postgres 로 notify_member_prefs 이동 마이그레이션을 시험한다. 실행: sh scripts/test-notify-member-prefs.sh (postgres 17 필요)
# 확인: (1) 방법별로 이벤트가 달랐던 멤버는 합집합 (2) 이동 전후 이벤트별 수신 여부가 같다 (3) 두 번 돌려도 같다
set -e
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgm.XXXXXX); P=${PGPORT_TEST:-54997}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 postgres <<'SQL'
create table public.workspaces (id uuid primary key);
create table public.accounts (id uuid primary key);
create table public.subscriptions (id uuid primary key default gen_random_uuid(), workspace_id uuid not null, account_id uuid,
  adapter_id uuid, notification_types text[] not null, enabled boolean not null default true);
insert into workspaces values ('00000000-0000-0000-0000-0000000000a1');
insert into accounts values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000003'), ('00000000-0000-0000-0000-000000000004'), ('00000000-0000-0000-0000-000000000005');
-- 1: 이메일은 새 문의만, 브라우저는 새 메시지만 -> 합집합 둘 다
-- 2: 켠 구독은 새 문의만, 꺼진 구독은 새 메시지 -> 켠 것만(새 문의)
-- 3: 켠 구독이 없고 꺼진 구독이 새 메시지 -> 새 메시지 선택을 남김
-- 4: 구독 없음 -> 행 없음(기본은 모두 받음)
-- 5: 이메일 구독 하나가 둘 다 -> 둘 다
insert into subscriptions (workspace_id, account_id, notification_types, enabled) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', '{conversation.opened}', true),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', '{message.from_contact}', true),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000002', '{conversation.opened}', true),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000002', '{message.from_contact}', false),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000003', '{message.from_contact}', false),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000005', '{conversation.opened,message.from_contact}', true);
-- 이동 전 수신 여부(켠 구독 중 그 이벤트를 가진 것이 있나)
create table before as
  select a.id acct, e ev, exists (select 1 from subscriptions s where s.account_id = a.id and s.enabled and e = any (s.notification_types)) recv
  from accounts a, unnest(array['conversation.opened','message.from_contact']) e;
\i supabase/migrations/20261213090000_notify_member_prefs.sql
\i supabase/migrations/20261213090000_notify_member_prefs.sql
do $$ begin
  assert (select types from notify_member_prefs where account_id = '00000000-0000-0000-0000-000000000001') = array['conversation.opened','message.from_contact'], 'union';
  assert (select types from notify_member_prefs where account_id = '00000000-0000-0000-0000-000000000002') = array['conversation.opened'], 'enabled only';
  assert (select types from notify_member_prefs where account_id = '00000000-0000-0000-0000-000000000003') = array['message.from_contact'], 'disabled kept';
  assert not exists (select 1 from notify_member_prefs where account_id = '00000000-0000-0000-0000-000000000004'), 'no row without subs';
  assert (select count(*) from notify_member_prefs) = 4, 'idempotent row count';
  -- 새 구조의 수신 여부: 켠 구독이 있고 멤버 선택(행이 없으면 모두)에 이벤트가 있다. 멤버가 켠 구독이 하나뿐이거나 이벤트가 같으면 전후가 같다
  assert not exists (
    select 1 from before b where b.recv <> (
      exists (select 1 from subscriptions s where s.account_id = b.acct and s.enabled)
      and b.ev = any (coalesce((select types from notify_member_prefs p where p.account_id = b.acct), array['conversation.opened','message.from_contact']))
    ) and b.acct <> '00000000-0000-0000-0000-000000000001'
  ), 'receive same before and after';
  -- 합집합 멤버(1)는 방법별 차이가 사라진다: 이벤트별로 받는 쪽이 늘 뿐 줄지 않는다
  assert not exists (
    select 1 from before b where b.acct = '00000000-0000-0000-0000-000000000001' and b.recv
      and not (b.ev = any (select unnest(types) from notify_member_prefs where account_id = b.acct))
  ), 'union never loses an event';
end $$;
SQL
echo "test-notify-member-prefs ok"
