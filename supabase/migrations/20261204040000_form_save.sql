-- 설문 질문 저장 명령. 질문 목록 전체를 한 트랜잭션에 바꾼다(순서는 배열 순서). 키가 겹치면 duplicate_key:<키> 로 거부한다.
-- 설문 제목도 함께 바꾼다. 응답은 질문 키로 저장하므로 질문 행을 다시 만들어도 응답은 그대로다. 운영 DB 에는 사람이 적용한다.
create or replace function public.cmd_form_save(p_ws uuid, p_form uuid, p_title text, p_questions jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare f forms; q jsonb; k text; seen text[] := '{}'; n int := 0;
begin
  select * into f from forms where id = p_form and workspace_id = p_ws for update;
  if f.id is null then raise exception 'form_not_found'; end if;
  if jsonb_typeof(p_questions) <> 'array' then raise exception 'invalid_questions'; end if;
  if jsonb_array_length(p_questions) > 100 then raise exception 'too_many_questions'; end if;
  if btrim(coalesce(p_title, '')) = '' then raise exception 'invalid_title'; end if;
  delete from form_questions where form_id = f.id;
  for q in select * from jsonb_array_elements(p_questions) loop
    k := q->>'key';
    if k is null or k !~ '^[a-z][a-z0-9_]{0,39}$' then raise exception 'invalid_key:%', coalesce(k, ''); end if;
    if k = any(seen) then raise exception 'duplicate_key:%', k; end if;
    seen := seen || k;
    insert into form_questions (form_id, position, kind, key, label, required, placeholder, help_text, hidden, reply_contact, options)
    values (f.id, n, q->>'kind', k, left(coalesce(q->>'label', ''), 200), coalesce((q->>'required')::boolean, false),
      nullif(left(q->>'placeholder', 200), ''), nullif(left(q->>'help_text', 300), ''), coalesce((q->>'hidden')::boolean, false),
      coalesce((q->>'reply_contact')::boolean, false), coalesce(q->'options', '[]'::jsonb));
    n := n + 1;
  end loop;
  update forms set title = left(btrim(p_title), 100) where id = f.id;
  return jsonb_build_object('count', n);
end $function$;

revoke all on function public.cmd_form_save(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_form_save(uuid, uuid, text, jsonb) to service_role;
