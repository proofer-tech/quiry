#!/bin/sh
# 수집 임시 고객 자동 삭제(20261214000000) 시험. 임시 postgres 를 띄워 돌린다. 실행: sh scripts/test-collect-purge.sh (postgres 17 필요)
set -e
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgcp.XXXXXX); P=${PGPORT_TEST:-54995}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 postgres <<'SQL'
create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create table workspaces (id uuid primary key default gen_random_uuid());
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, external_id text, memo text, draft boolean not null default true, merged_into uuid, created_at timestamptz default now());
create table contact_identities (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, kind text, value text);
create table devices (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, auth_user_id uuid);
create table conversations (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid references contacts(id) on delete cascade);
create table contact_tags (contact_id uuid not null references contacts(id) on delete cascade, tag text);
create table link_tokens (token_hash text primary key, contact_id uuid not null);
create table events (id bigserial primary key, aggregate_id uuid, type text);
\i supabase/migrations/20261213070000_widget_collect.sql
\i supabase/migrations/20261214000000_collect_draft_purge.sql
create function mk(ws uuid, em text, age text, collect boolean default true) returns uuid language plpgsql as $$
declare u uuid; c uuid;
begin
  insert into auth.users (email) values (em) returning id into u;
  insert into contacts (workspace_id, created_at) values (ws, now() - age::interval) returning id into c;
  insert into devices (workspace_id, contact_id, auth_user_id) values (ws, c, u);
  if collect then insert into collect_visitors values (ws, 'k' || u, u, now() - age::interval); end if;
  insert into contact_visits (workspace_id, contact_id, url) values (ws, c, 'https://x.co');
  insert into events (aggregate_id, type) values (c, 'contact.created');
  return c;
end $$;
do $$
declare w uuid; old_ uuid; young uuid; named uuid; conv uuid; tagged uuid; tok uuid; widget uuid; mrg uuid; ev uuid; r jsonb; keep uuid[];
begin
  insert into workspaces default values returning id into w;
  old_  := mk(w, 'collect-1@collect.invalid', '25 hours');
  young := mk(w, 'collect-2@collect.invalid', '23 hours');
  named := mk(w, 'collect-3@collect.invalid', '30 hours'); update contacts set name = '홍길동', draft = false where id = named;
  conv  := mk(w, 'collect-4@collect.invalid', '30 hours'); insert into conversations (workspace_id, contact_id) values (w, conv);
  tagged:= mk(w, 'collect-5@collect.invalid', '30 hours'); insert into contact_tags values (tagged, 't');
  tok   := mk(w, 'collect-6@collect.invalid', '30 hours'); insert into link_tokens values ('h', tok);
  widget:= mk(w, 'person@real.co', '30 hours', false);   -- 수집이 아닌 길(위젯 등)
  mrg   := mk(w, 'collect-7@collect.invalid', '30 hours'); insert into contacts (workspace_id, merged_into) values (w, mrg);
  ev    := mk(w, 'collect-8@collect.invalid', '30 hours'); insert into events (aggregate_id, type) values (ev, 'contact.edit');
  keep := array[young, named, conv, tagged, tok, widget, mrg, ev];

  r := purge_collect_drafts(1000);
  raise notice '%', r;
  assert not exists (select 1 from contacts where id = old_), '25시간 지난 방문만 고객은 지워짐';
  assert not exists (select 1 from contact_visits where contact_id = old_), '방문 기록 지워짐';
  assert not exists (select 1 from devices where contact_id = old_), '기기 지워짐';
  assert not exists (select 1 from collect_visitors where auth_user_id in (select id from auth.users where email = 'collect-1@collect.invalid')), 'collect_visitors 지워짐';
  assert not exists (select 1 from auth.users where email = 'collect-1@collect.invalid'), '수집 로그인 사용자 지워짐';
  assert (select count(*) from contacts where id = any(keep)) = 8, '24시간 전, 식별값, 대화, 태그, 토큰, 위젯 고객, 병합 관계, 다른 이벤트가 있으면 남음';
  assert (select count(*) from auth.users) = 8, '다른 사용자는 그대로(지운 것은 1명)';
  assert (select count(*) from contact_visits) = 8, '남은 고객의 방문 기록은 그대로';
  assert (r->>'contacts')::int = 1;
  -- 한도: 둘 만들고 1 만 지움
  perform mk(w, 'collect-a@collect.invalid', '50 hours'); perform mk(w, 'collect-b@collect.invalid', '50 hours');
  assert (purge_collect_drafts(1)->>'contacts')::int = 1, '상한 1';
  assert (purge_collect_drafts(1000)->>'contacts')::int = 1, '나머지 1';
  assert (purge_collect_drafts(1000)->>'contacts')::int = 0, '멱등';
  raise notice 'PASS';
end $$;
SQL
