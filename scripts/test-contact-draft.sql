-- 고객 임시(draft) 상태(20261213110000) 시험: 전이와 기존 데이터 채우기. 기초 테이블은 뼈대로 만든다.
create table contacts (id uuid primary key default gen_random_uuid(), workspace_id uuid, name text, external_id text);
create table contact_identities (id uuid primary key default gen_random_uuid(), workspace_id uuid, contact_id uuid, kind text, value text);
-- 마이그레이션 전에 있던 고객(채우기 시험)
insert into contacts (id, name, external_id) values
  ('00000000-0000-0000-0000-000000000001', null, null), ('00000000-0000-0000-0000-000000000002', '  ', ''),
  ('00000000-0000-0000-0000-000000000003', '김', null), ('00000000-0000-0000-0000-000000000004', null, 'u1'),
  ('00000000-0000-0000-0000-000000000005', null, null), ('00000000-0000-0000-0000-000000000006', null, null);
insert into contact_identities (contact_id, kind, value) values ('00000000-0000-0000-0000-000000000005', 'email', 'a@b.c'), ('00000000-0000-0000-0000-000000000006', 'phone', '   ');
\i supabase/migrations/20261213110000_contact_draft.sql

create function chk(label text, got boolean, want boolean) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL % got % want %', label, got, want; end if; raise notice 'ok %', label; end $$;
create function d(c uuid) returns boolean language sql as $$ select draft from contacts where id = c $$;

-- 채우기: 직접 계산과 0건 차이
do $$ declare n int; begin
  select count(*) into n from contacts where draft is distinct from (
    btrim(coalesce(name,'')) = '' and btrim(coalesce(external_id,'')) = ''
    and not exists (select 1 from contact_identities i where i.contact_id = contacts.id and btrim(coalesce(i.value,'')) <> ''));
  if n <> 0 then raise exception 'FAIL backfill diff %', n; end if; raise notice 'ok backfill diff 0';
end $$;
select chk('backfill empty', d('00000000-0000-0000-0000-000000000001'), true);
select chk('backfill blank name', d('00000000-0000-0000-0000-000000000002'), true);
select chk('backfill name', d('00000000-0000-0000-0000-000000000003'), false);
select chk('backfill external', d('00000000-0000-0000-0000-000000000004'), false);
select chk('backfill email', d('00000000-0000-0000-0000-000000000005'), false);
select chk('backfill blank phone', d('00000000-0000-0000-0000-000000000006'), true);

-- 전이
insert into contacts (id) values ('00000000-0000-0000-0000-0000000000a1');
select chk('insert empty', d('00000000-0000-0000-0000-0000000000a1'), true);
update contacts set name = '이름' where id = '00000000-0000-0000-0000-0000000000a1';
select chk('name set', d('00000000-0000-0000-0000-0000000000a1'), false);
update contacts set name = ' ' where id = '00000000-0000-0000-0000-0000000000a1';
select chk('name cleared', d('00000000-0000-0000-0000-0000000000a1'), true);
update contacts set external_id = 'x' where id = '00000000-0000-0000-0000-0000000000a1';
select chk('external set', d('00000000-0000-0000-0000-0000000000a1'), false);
update contacts set external_id = null where id = '00000000-0000-0000-0000-0000000000a1';
select chk('external cleared', d('00000000-0000-0000-0000-0000000000a1'), true);
insert into contact_identities (id, contact_id, kind, value) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'email', 'x@y.z');
select chk('email added', d('00000000-0000-0000-0000-0000000000a1'), false);
delete from contact_identities where id = '00000000-0000-0000-0000-0000000000b1';
select chk('email deleted', d('00000000-0000-0000-0000-0000000000a1'), true);
insert into contacts (id, name) values ('00000000-0000-0000-0000-0000000000a2', '이름');
insert into contact_identities (id, contact_id, kind, value) values ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'phone', '010');
update contacts set name = null where id = '00000000-0000-0000-0000-0000000000a2';
select chk('name cleared, phone remains', d('00000000-0000-0000-0000-0000000000a2'), false);
-- 병합: 식별자가 a2 -> a1 로 옮겨 간다
update contact_identities set contact_id = '00000000-0000-0000-0000-0000000000a1' where id = '00000000-0000-0000-0000-0000000000b2';
select chk('merge target', d('00000000-0000-0000-0000-0000000000a1'), false);
select chk('merge source', d('00000000-0000-0000-0000-0000000000a2'), true);
-- 값만 비우기
update contact_identities set value = '' where id = '00000000-0000-0000-0000-0000000000b2';
select chk('value blanked', d('00000000-0000-0000-0000-0000000000a1'), true);
