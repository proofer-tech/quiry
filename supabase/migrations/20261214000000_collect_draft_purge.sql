-- 코어 방문 추적으로만 생긴 임시 고객을 하루 뒤 지운다(티켓 8d2c710a). 운영 DB 에는 사람이 적용한다. 멱등.
-- 지울 고객: 수집 로그인 사용자(collect_visitors)에 묶인 기기만 있고, draft 이고, 만든 지 24시간이 지났고, 방문 기록 말고는 아무 기록이 없는 고객.
-- '아무 기록'의 기준: contacts 를 가리키는 모든 외래 키 표(대화, 설문 응답, 링크 클릭, 태그, 추가 필드 값, 센드 수신, 가져오기 줄 등)와
--   외래 키는 없지만 고객 id 를 담는 표(messages.sender_contact_id, link_tokens, conversation_notify_off, notify_off_codes),
--   이 고객에 합쳐진 고객, 합쳐져 사라진 고객, contact.created 말고 다른 이벤트(수정, 태그, 메모 등), 메모, 이름이 아닌 식별값(비어 있지 않은 contact_identities).
--   새 표가 생겨도 외래 키만 걸면 자동으로 '기록'으로 센다.
create or replace function public.purge_collect_drafts(p_limit int default 1000) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record; v_users uuid[]; n_c int; n_v int; n_d int; n_i int; n_e int; n_cv int; n_u int;
begin
  create temp table if not exists _cd (id uuid primary key) on commit drop;
  truncate _cd;
  insert into _cd
  select c.id from contacts c
  where c.draft and c.merged_into is null and c.created_at < now() - interval '24 hours'
    and coalesce(btrim(c.memo), '') = ''
    and exists (select 1 from devices d join collect_visitors v on v.auth_user_id = d.auth_user_id and v.workspace_id = d.workspace_id where d.contact_id = c.id)
    and not exists (select 1 from devices d where d.contact_id = c.id and not exists
      (select 1 from collect_visitors v where v.auth_user_id = d.auth_user_id and v.workspace_id = d.workspace_id))
    and not exists (select 1 from contacts m where m.merged_into = c.id)
    and not exists (select 1 from contact_identities i where i.contact_id = c.id and btrim(coalesce(i.value, '')) <> '')
    and not exists (select 1 from events e where e.aggregate_id = c.id and e.type <> 'contact.created')
  order by c.created_at limit greatest(p_limit, 0);

  -- 기록이 있는 표를 걸러 낸다: 고객을 가리키는 외래 키(devices, contact_visits, contact_identities 는 같이 지울 표라 뺀다) + 외래 키 없는 열
  for r in
    select distinct n.nspname as s, k.relname as t, a.attname as col
    from pg_constraint o
    join pg_class k on k.oid = o.conrelid join pg_namespace n on n.oid = k.relnamespace
    join pg_attribute a on a.attrelid = o.conrelid and a.attnum = o.conkey[1]
    where o.contype = 'f' and o.confrelid = 'public.contacts'::regclass and array_length(o.conkey, 1) = 1
      and k.relname not in ('devices', 'contact_visits', 'contact_identities', 'contacts')
    union
    select 'public', t, col from (values ('messages', 'sender_contact_id'), ('conversations', 'contact_id'), ('link_tokens', 'contact_id'),
      ('conversation_notify_off', 'contact_id'), ('notify_off_codes', 'contact_id')) x(t, col)
    where to_regclass('public.' || t) is not null
  loop
    execute format('delete from _cd where id in (select %I from %I.%I where %I is not null and %I in (select id from _cd))', r.col, r.s, r.t, r.col, r.col);
  end loop;

  select array_agg(distinct d.auth_user_id) into v_users from devices d where d.contact_id in (select id from _cd) and d.auth_user_id is not null;
  delete from events where aggregate_id in (select id from _cd) and type = 'contact.created'; get diagnostics n_e = row_count;
  delete from contact_visits where contact_id in (select id from _cd); get diagnostics n_v = row_count;
  delete from devices where contact_id in (select id from _cd); get diagnostics n_d = row_count;
  delete from contact_identities where contact_id in (select id from _cd); get diagnostics n_i = row_count;
  delete from contacts where id in (select id from _cd); get diagnostics n_c = row_count;
  delete from collect_visitors where auth_user_id = any(coalesce(v_users, '{}')); get diagnostics n_cv = row_count;
  -- 수집용 로그인 사용자만(이메일이 collect-...@collect.invalid). 다른 기기나 실제 계정이 쓰는 사용자는 지우지 않는다.
  delete from auth.users u where u.id = any(coalesce(v_users, '{}')) and u.email like 'collect-%@collect.invalid'
    and not exists (select 1 from devices d where d.auth_user_id = u.id) and not exists (select 1 from collect_visitors v where v.auth_user_id = u.id);
  get diagnostics n_u = row_count;
  return jsonb_build_object('contacts', n_c, 'contact_visits', n_v, 'devices', n_d, 'contact_identities', n_i, 'events', n_e, 'collect_visitors', n_cv, 'auth_users', n_u);
end $$;
revoke all on function public.purge_collect_drafts(int) from public, anon, authenticated;
grant execute on function public.purge_collect_drafts(int) to service_role;
