#!/bin/sh
# 가입자 고객 기록 시험: 가입 동의 경로(ensure_device -> cmd_contact_identify_external)가 사이트 quiry 의 고객에 external_id = 계정 id 와
# 확인된 이메일(contact_identities.verified_at)을 남기는지 임시 postgres 로 확인한다. 실행: sh scripts/test-signup-contact.sh (postgres 17 필요)
# 세 함수는 저장소 마이그레이션에 정의가 없어(초기 스키마) 운영 정의(pg_get_functiondef, 2026-12-25)를 그대로 옮겨 왔다. 운영 정의가 바뀌면 함께 고친다
set -e
export LC_ALL=en_US.UTF-8
D=$(mktemp -d /tmp/pgsc.XXXXXX); P=${PGPORT_TEST:-54995}; B=${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}
trap '"$B"/pg_ctl -D "$D" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
"$B"/initdb -D "$D" -U postgres >/dev/null
"$B"/pg_ctl -D "$D" -o "-p $P -k $D" -l "$D/log" -w start >/dev/null
"$B"/psql -h "$D" -p "$P" -U postgres -q -v ON_ERROR_STOP=1 postgres <<'SQL'
create table workspaces (id uuid primary key default gen_random_uuid());
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, external_id text, merged_into uuid, last_seen_at timestamptz);
create table devices (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, auth_user_id uuid, user_agent text, last_active_at timestamptz);
create table contact_identities (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, kind text, value text, verified_at timestamptz, notify boolean default true, created_at timestamptz default now(),
  unique (workspace_id, kind, value, contact_id));
create unique index contact_identities_verified_uq on contact_identities (workspace_id, kind, value) where verified_at is not null;
create table events (id bigserial primary key, workspace_id uuid, type text, aggregate_id uuid);
create function emit_event(ws uuid, t text, at text, aid uuid, actor jsonb, p jsonb) returns void language sql as $$ insert into events (workspace_id, type, aggregate_id) values (ws, t, aid) $$;
create function merge_contacts_internal(src uuid, dst uuid, actor jsonb) returns void language sql as $$
  update contact_identities set contact_id = dst where contact_id = src; update contacts set merged_into = dst where id = src $$;

CREATE OR REPLACE FUNCTION public.ensure_device(p_ws uuid, p_auth_user uuid, p_user_agent text) RETURNS jsonb LANGUAGE plpgsql AS $function$
declare d devices; v_contact uuid;
begin
  select * into d from devices where auth_user_id = p_auth_user;
  if d.id is not null then
    if d.workspace_id <> p_ws then raise exception 'device_workspace_mismatch'; end if;
    update devices set last_active_at = now(), user_agent = left(coalesce(p_user_agent, user_agent), 300) where id = d.id;
    select coalesce(c.merged_into, c.id) into v_contact from contacts c where c.id = d.contact_id;
    if v_contact <> d.contact_id then update devices set contact_id = v_contact where id = d.id; end if;
    return jsonb_build_object('device_id', d.id, 'contact_id', v_contact, 'created', false);
  end if;
  insert into contacts (workspace_id, last_seen_at) values (p_ws, now()) returning id into v_contact;
  insert into devices (workspace_id, contact_id, auth_user_id, user_agent, last_active_at)
  values (p_ws, v_contact, p_auth_user, left(p_user_agent, 300), now()) returning * into d;
  return jsonb_build_object('device_id', d.id, 'contact_id', v_contact, 'created', true);
end $function$;

CREATE OR REPLACE FUNCTION public.cmd_contact_verified(p_device uuid, p_kind text, p_value text, p_via text DEFAULT NULL::text) RETURNS jsonb LANGUAGE plpgsql AS $function$
declare d devices; v_target uuid; r record; v_merged int := 0;
begin
  select * into d from devices where id = p_device;
  if d.id is null then raise exception 'device_not_found'; end if;
  select contact_id into v_target from contact_identities
    where workspace_id = d.workspace_id and kind = p_kind and value = p_value and verified_at is not null;
  v_target := coalesce(v_target, d.contact_id);
  for r in select distinct ci.contact_id from contact_identities ci join contacts c on c.id = ci.contact_id
           where ci.workspace_id = d.workspace_id and ci.kind = p_kind and ci.value = p_value
             and ci.contact_id <> v_target and c.merged_into is null
           union select d.contact_id where d.contact_id <> v_target loop
    perform merge_contacts_internal(r.contact_id, v_target, jsonb_build_object('type','contact','id',d.contact_id));
    v_merged := v_merged + 1;
  end loop;
  insert into contact_identities (workspace_id, contact_id, kind, value, verified_at)
    values (d.workspace_id, v_target, p_kind, p_value, now())
    on conflict (workspace_id, kind, value, contact_id) do update set verified_at = coalesce(contact_identities.verified_at, now());
  update devices set contact_id = v_target where id = d.id;
  perform emit_event(d.workspace_id, 'contact.identified', 'contact', v_target, jsonb_build_object('type','contact','id',v_target),
    jsonb_build_object('contact_id', v_target, 'kind', p_kind, 'verified', true, 'merged', v_merged, 'via', coalesce(p_via, 'widget'), 'visibility', 'internal'));
  return jsonb_build_object('contact_id', v_target, 'merged', v_merged);
end $function$;

CREATE OR REPLACE FUNCTION public.cmd_contact_identify_external(p_device uuid, p_external_id text, p_email text, p_name text) RETURNS jsonb LANGUAGE plpgsql AS $function$
declare d devices; v_owner uuid;
begin
  select * into d from devices where id = p_device;
  if d.id is null then raise exception 'device_not_found'; end if;
  select id into v_owner from contacts where workspace_id = d.workspace_id and external_id = p_external_id and merged_into is null;
  if v_owner is not null and v_owner <> d.contact_id then
    perform merge_contacts_internal(d.contact_id, v_owner, jsonb_build_object('type','contact','id',d.contact_id));
    update devices set contact_id = v_owner where id = d.id;
  elsif v_owner is null then
    update contacts set external_id = p_external_id where id = d.contact_id;
    v_owner := d.contact_id;
  end if;
  if p_name is not null then update contacts set name = coalesce(name, left(p_name, 100)) where id = v_owner; end if;
  if p_email is not null then perform cmd_contact_verified(d.id, 'email', lower(trim(p_email))); end if;
  select contact_id into v_owner from devices where id = d.id;
  return jsonb_build_object('contact_id', v_owner);
end $function$;

-- grant() 순서 그대로: identify(이메일, 이름) 한 번, 약관마다 consent(이메일 없이 identify) 한 번
do $$
declare w uuid; acct text := gen_random_uuid()::text; dev uuid; c uuid; c2 uuid;
begin
  insert into workspaces default values returning id into w;
  dev := (ensure_device(w, gen_random_uuid(), 'quiry-server')->>'device_id')::uuid;
  c := (cmd_contact_identify_external(dev, acct, 'member@example.com', '회원')->>'contact_id')::uuid;
  assert (cmd_contact_identify_external(dev, acct, null, null)->>'contact_id')::uuid = c, 'terms 동의도 같은 고객';
  assert (cmd_contact_identify_external(dev, acct, null, null)->>'contact_id')::uuid = c, 'dpa 동의도 같은 고객';
  assert (select external_id from contacts where id = c) = acct, 'external_id = 계정 id';
  assert (select count(*) from contacts where external_id = acct and merged_into is null) = 1, '고객은 하나';
  assert (select count(*) from contact_identities where contact_id = c and kind = 'email' and value = 'member@example.com' and verified_at is not null) = 1, '확인된 이메일';
  assert (select name from contacts where id = c) = '회원';
  -- 같은 이메일로 먼저 남은 미확인 연락처(예: 폼 제출)는 가입자 고객으로 합쳐지고 확인된 이메일은 하나다
  insert into contacts (workspace_id) values (w) returning id into c2;
  insert into contact_identities (workspace_id, contact_id, kind, value) values (w, c2, 'email', 'early@example.com');
  acct := gen_random_uuid()::text;
  dev := (ensure_device(w, gen_random_uuid(), 'quiry-server')->>'device_id')::uuid;
  c := (cmd_contact_identify_external(dev, acct, 'Early@Example.com', null)->>'contact_id')::uuid;
  assert (select external_id from contacts where id = c) = acct;
  assert (select count(*) from contact_identities where value = 'early@example.com' and verified_at is not null and contact_id = c) = 1, '합친 고객에 확인된 이메일';
  assert (select merged_into from contacts where id = c2) = c, '미확인 연락처는 가입자 고객으로 합쳐진다';
end $$;
\echo signup contact ok
SQL
