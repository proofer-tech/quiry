-- 가져오기 3/4 서버(티켓 0829bc41, 요구 f6ef7bb1 번호 7, 19): 대화 확인 단계의 숫자, 되돌리기 미리 보기의 대화 수. 계약: docs/import.md 3절. 멱등.
-- 적용 순서: 앱 코드보다 먼저 적용한다. 기존 함수는 이름, 인자, 반환 모양이 그대로이거나 키만 늘어 예전 앱 코드는 그대로 돈다.
-- 선행: 20261228100000_import_conv_key.sql. 운영 적용은 사용자 승인 뒤에 한다.
-- 되돌리는 SQL(이 파일을 쓰는 앱 코드를 먼저 되돌린 뒤): 20261228100000 의 cmd_import_conv_existing, 20261228030000 의 cmd_import_undo_preview 를 다시 적용하고
--   drop function public.cmd_import_conv_found(uuid, jsonb);

-- 1) 이미 있는 대화의 수와 그 메시지 수. 반영(cmd_import_chunk)과 같은 판정이다: 있는 대화와 고객, 열쇠가 같거나, 같은 배열의 앞 작업과 같은 것.
--    한 고객의 대화는 계획의 한 조각에 모이므로 조각마다 불러 더해도 된다.
create or replace function public.cmd_import_conv_found(p_ws uuid, p_ops jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  with c as (
    select n, o->>'contact' as contact, o->'msgs' as msgs, (select min((e->>'at')::timestamptz) from jsonb_array_elements(o->'msgs') e) as at
    from jsonb_array_elements(p_ops) with ordinality as x(o, n) where o->>'t' = 'conv'
  ), k as (
    select n, contact, jsonb_array_length(msgs) as size,
      import_conv_key(at, array(select e->>'b' from jsonb_array_elements(msgs) e where (e->>'at')::timestamptz = at)) as key from c
  ), r as (
    select size, contact, key, row_number() over (partition by contact, key order by n) as nth from k
  )
  select jsonb_build_object('conversations', count(*), 'messages', coalesce(sum(size), 0)) from r
  where nth > 1 or exists (select 1 from conversations v where v.workspace_id = p_ws and v.import_key = r.key
    and v.contact_id = case when r.contact ~ '^[0-9a-f-]{36}$' then r.contact::uuid end)
$$;

create or replace function public.cmd_import_conv_existing(p_ws uuid, p_ops jsonb) returns int
language sql stable security definer set search_path = public as $$
  select (cmd_import_conv_found(p_ws, p_ops)->>'conversations')::int
$$;

-- 2) 되돌리기 미리 보기에 지워질 대화 수와 남는 대화 수를 더한다. cmd_import_undo 와 같은 판정:
--    가져온 메시지를 지운 뒤 메시지가 없는 대화만 지운다.
create or replace function public.cmd_import_undo_preview(p_account uuid, p_import uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare i imports; v_remove int; v_conv int; v_keep int;
begin
  select * into i from imports where id = p_import;
  perform import_undo_check(p_account, i);
  v_remove := cardinality(import_undo_remove(i));
  select count(*) filter (where not x.stays), count(*) filter (where x.stays) into v_conv, v_keep from (
    select exists (select 1 from messages m where m.conversation_id = v.id and m.import_id is distinct from i.id) as stays
    from conversations v where v.import_id = i.id
  ) x;
  return jsonb_build_object('remove_contacts', v_remove,
    'keep_contacts', (select count(*) from contacts where import_id = i.id) - v_remove,
    'revert_contacts', cardinality(import_undo_revert(i)),
    'void_consents', (select count(*) from import_undo_events(i)),
    'remove_conversations', v_conv, 'keep_conversations', v_keep);
end $$;

revoke all on function public.cmd_import_conv_found(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_import_conv_found(uuid, jsonb) to service_role;
revoke all on function public.cmd_import_conv_existing(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_import_conv_existing(uuid, jsonb) to service_role;
revoke all on function public.cmd_import_undo_preview(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cmd_import_undo_preview(uuid, uuid) to service_role;
