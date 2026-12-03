-- 설문 가져오기 만들기 명령. 비공개(closed) 설문과 질문을 한 트랜잭션에 만든다. 운영 DB 에는 사람이 적용한다.
-- Free 설문 한도는 forms_limit_ins 트리거가 form_limit 로 거절한다(새 설문과 같은 이유). 질문은 200개까지(cmd_form_save 는 100개).
create or replace function public.cmd_form_import(p_ws uuid, p_site uuid, p_title text, p_questions jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare f_id uuid; q jsonb; k text; seen text[] := '{}'; n int := 0;
begin
  if not exists (select 1 from widgets where id = p_site and workspace_id = p_ws) then raise exception 'site_not_found'; end if;
  if jsonb_typeof(p_questions) <> 'array' then raise exception 'invalid_questions'; end if;
  if jsonb_array_length(p_questions) > 200 then raise exception 'too_many_questions'; end if;
  if btrim(coalesce(p_title, '')) = '' then raise exception 'invalid_title'; end if;
  insert into forms (workspace_id, widget_id, title, status) values (p_ws, p_site, left(btrim(p_title), 60), 'closed') returning id into f_id;
  for q in select * from jsonb_array_elements(p_questions) loop
    k := q->>'key';
    if k is null or k !~ '^[a-z][a-z0-9_]{0,39}$' then raise exception 'invalid_key:%', coalesce(k, ''); end if;
    if k = any(seen) then raise exception 'duplicate_key:%', k; end if;
    seen := seen || k;
    insert into form_questions (form_id, position, kind, key, label, required, help_text, hidden, options)
    values (f_id, n, q->>'kind', k, left(coalesce(q->>'label', ''), 200), coalesce((q->>'required')::boolean, false),
      nullif(left(q->>'help_text', 300), ''), coalesce((q->>'hidden')::boolean, false), coalesce(q->'options', '[]'::jsonb));
    n := n + 1;
  end loop;
  return jsonb_build_object('form_id', f_id, 'count', n);
end $function$;

revoke all on function public.cmd_form_import(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_form_import(uuid, uuid, text, jsonb) to service_role;
