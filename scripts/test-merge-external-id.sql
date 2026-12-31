begin;
set local client_min_messages = warning;
\i :migration
create temp table fails (msg text);
create function pg_temp.chk(ok boolean, m text) returns void language plpgsql as $$
begin if ok is not true then insert into fails values (m); end if; end $$;
create function pg_temp.mk(w uuid, n text, ext text) returns uuid language sql as $$
  insert into contacts (workspace_id, name, external_id) values (w, n, ext) returning id $$;
create function pg_temp.locks(w uuid) returns bigint language sql as $$
  select count(*) from events where workspace_id = w and type like 'workspace.contact_%locked' $$;

do $$
declare w uuid; own uuid := gen_random_uuid(); a uuid; b uuid; dev uuid; r uuid; n bigint;
begin
  insert into auth.users (id, email) values (own, own || '@example.com');
  insert into accounts (id, email) values (own, own || '@example.com') on conflict (id) do nothing;
  insert into workspaces (slug, name, plan, owner_account_id) values ('merge-' || left(own::text, 8), 'm', 'free', own) returning id into w;

  -- 1 번호 있는 고객 -> 번호 없는 고객
  begin
    a := pg_temp.mk(w, '가', 'ext-1'); b := pg_temp.mk(w, '나', null);
    perform cmd_merge_contacts(own, a, b);
    perform pg_temp.chk((select external_id = 'ext-1' and merged_into is null and name = '나' from contacts where id = b), '1 남는 고객에 번호가 옮겨진다');
    perform pg_temp.chk((select external_id is null and merged_into = b from contacts where id = a), '1 원래 고객은 번호 없이 병합됨');
  exception when unique_violation then insert into fails values ('1 있음 -> 없음: ' || sqlerrm); end;

  -- 2 번호 없는 고객 -> 번호 있는 고객
  begin
    a := pg_temp.mk(w, '가', null); b := pg_temp.mk(w, null, 'ext-2');
    perform cmd_merge_contacts(own, a, b);
    perform pg_temp.chk((select external_id = 'ext-2' and merged_into is null and name = '가' from contacts where id = b), '2 남는 고객의 번호가 유지된다');
    perform pg_temp.chk((select external_id is null and merged_into = b from contacts where id = a), '2 원래 고객은 병합됨');
  exception when unique_violation then insert into fails values ('2 없음 -> 있음: ' || sqlerrm); end;

  -- 3 둘 다 있으면 남는 고객의 번호
  a := pg_temp.mk(w, '가', 'ext-3a'); b := pg_temp.mk(w, '나', 'ext-3b');
  perform cmd_merge_contacts(own, a, b);
  perform pg_temp.chk((select external_id = 'ext-3b' from contacts where id = b), '3 둘 다 있으면 남는 고객의 번호');

  -- 4 사이트 로그인: 처음 보는 번호의 방문자가, 번호 없이 확인된 이메일을 가진 고객과 같은 사람일 때
  begin
    b := pg_temp.mk(w, '메일 고객', null);
    insert into contact_identities (workspace_id, contact_id, kind, value, verified_at) values (w, b, 'email', 'm@example.com', now());
    a := pg_temp.mk(w, null, null);
    insert into devices (workspace_id, contact_id) values (w, a) returning id into dev;
    r := (cmd_contact_identify_external(dev, 'ext-4', 'm@example.com', null)->>'contact_id')::uuid;
    perform pg_temp.chk(r = b and (select external_id = 'ext-4' from contacts where id = b), '4 확인된 이메일의 고객에 번호가 붙는다');
    perform pg_temp.chk((cmd_contact_identify_external(dev, 'ext-4', 'm@example.com', null)->>'contact_id')::uuid = b, '4 다시 로그인해도 같은 고객');
  exception when unique_violation then insert into fails values ('4 로그인 병합: ' || sqlerrm); end;

  -- 5 번호만 있는 고객을 익명 방문자(draft)에 병합: 고객 수가 그대로라 한도 잠금 이벤트가 없어야 한다(한도와 같을 때, 한도를 1명 넘겨 잠겼을 때)
  begin
    select count(*) into n from contacts where workspace_id = w and merged_into is null and not draft and deleted_at is null;
    a := pg_temp.mk(w, null, 'ext-5'); b := pg_temp.mk(w, null, null);
    perform pg_temp.chk((select draft from contacts where id = b), '5 준비: 방문자는 draft');
    update workspaces set plan_override = jsonb_build_object('contact_limit', n + 1) where id = w;
    perform contacts_unlock(w, 'test'); n := pg_temp.locks(w);
    perform cmd_merge_contacts(own, a, b);
    perform pg_temp.chk((select not draft and external_id = 'ext-5' from contacts where id = b), '5 남는 고객은 draft 가 아니다');
    perform pg_temp.chk(pg_temp.locks(w) = n, '5 한도와 같을 때 잠금 이벤트 없음');
    a := b; b := pg_temp.mk(w, null, null);
    update workspaces set plan_override = jsonb_build_object('contact_limit', (plan_override->>'contact_limit')::int - 1) where id = w;
    perform contacts_unlock(w, 'test'); n := pg_temp.locks(w);
    perform pg_temp.chk((select contact_locked_at is not null from workspaces where id = w), '5 준비: 한도를 넘겨 잠김');
    perform cmd_merge_contacts(own, a, b);
    perform pg_temp.chk(pg_temp.locks(w) = n, '5 잠긴 상태에서 잠금 이벤트 없음');
  exception when unique_violation then insert into fails values ('5 방문자에 병합: ' || sqlerrm); end;
end $$;
select 'FAIL ' || msg from fails \g (tuples_only=on format=unaligned)
do $$ begin if exists (select 1 from fails) then raise exception 'merge external id 실패 %건', (select count(*) from fails); end if; end $$;
rollback;
\echo merge external id ok
