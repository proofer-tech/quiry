-- form_questions.reply_contact 열을 지운다. 코드가 이 열을 읽고 쓰지 않는 배포 뒤에 적용한다(운영 DB 에는 사람이 적용).
-- cmd_form_save 가 이 열에 쓰므로 열 없이 다시 만든 뒤 열을 지운다. 멱등.
drop function if exists public.cmd_form_save(uuid, uuid, text, jsonb);
create or replace function public.cmd_form_save(p_ws uuid, p_form uuid, p_title text, p_questions jsonb, p_description text default null)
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
    insert into form_questions (form_id, position, kind, key, label, required, placeholder, help_text, hidden, options, max_length, display, max_choices, allow_other)
    values (f.id, n, q->>'kind', k, left(coalesce(q->>'label', ''), 200), coalesce((q->>'required')::boolean, false),
      nullif(left(q->>'placeholder', 200), ''), nullif(left(q->>'help_text', 300), ''), coalesce((q->>'hidden')::boolean, false),
      coalesce(q->'options', '[]'::jsonb),
      nullif(q->>'max_length', '')::int, coalesce(nullif(q->>'display', ''), 'buttons'), nullif(q->>'max_choices', '')::int,
      coalesce((q->>'allow_other')::boolean, false));
    n := n + 1;
  end loop;
  update forms set title = left(btrim(p_title), 60), description = nullif(left(btrim(coalesce(p_description, '')), 300), '') where id = f.id;
  return jsonb_build_object('count', n);
end $function$;

revoke all on function public.cmd_form_save(uuid, uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.cmd_form_save(uuid, uuid, text, jsonb, text) to service_role;

alter table public.form_questions drop column if exists reply_contact;
