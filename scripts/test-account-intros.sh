#!/bin/sh
# 임시 postgres 로 mark_intro_seen 을 시험한다. 실행: sh scripts/test-account-intros.sh (postgres 17 필요)
set -e
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgi.XXXXXX); P=${PGPORT_TEST:-54998}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 postgres <<'SQL'
create role anon; create role authenticated; create role service_role;
create table public.accounts (id uuid primary key, created_at timestamptz not null default now());
insert into accounts (id) values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
\i supabase/migrations/20261204100000_account_intros.sql
do $$ declare r text[]; begin
  perform mark_intro_seen('00000000-0000-0000-0000-000000000001', 'form_shortcut');
  r := mark_intro_seen('00000000-0000-0000-0000-000000000001', 'form_shortcut');  -- 두 번째는 오류 없이 그대로
  assert r = array['form_shortcut'], 'idempotent';
  r := mark_intro_seen('00000000-0000-0000-0000-000000000001', 'form_inbox');
  assert r = array['form_shortcut','form_inbox'], 'two kinds';
  assert (select seen_intros from accounts where id = '00000000-0000-0000-0000-000000000002') = '{}', 'other account untouched';
  assert not has_function_privilege('authenticated', 'public.mark_intro_seen(uuid,text)', 'execute'), 'authenticated blocked';
  assert has_function_privilege('service_role', 'public.mark_intro_seen(uuid,text)', 'execute'), 'service ok';
end $$;
SQL
echo "test-account-intros ok"
