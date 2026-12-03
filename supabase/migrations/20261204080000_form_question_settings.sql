-- 질문 설정 네 가지: 최대 글자 수(짧은 글 기본 100, 긴 글 기본 2000), 보여 주는 방식(buttons 나란히, select 목록),
-- 고를 수 있는 개수(null 은 제한 없음), 기타 허용. 기존 질문은 기본값으로 동작한다(max_length 가 null 이면 종류별 기본값).
-- cmd_form_save 가 새 열을 함께 저장한다. 운영 DB 에는 사람이 적용한다.
alter table public.form_questions add column if not exists max_length int check (max_length is null or max_length between 1 and 4000);
alter table public.form_questions add column if not exists display text not null default 'buttons' check (display in ('buttons', 'select'));
alter table public.form_questions add column if not exists max_choices int check (max_choices is null or max_choices between 1 and 50);
alter table public.form_questions add column if not exists allow_other boolean not null default false;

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
    insert into form_questions (form_id, position, kind, key, label, required, placeholder, help_text, hidden, reply_contact, options, max_length, display, max_choices, allow_other)
    values (f.id, n, q->>'kind', k, left(coalesce(q->>'label', ''), 200), coalesce((q->>'required')::boolean, false),
      nullif(left(q->>'placeholder', 200), ''), nullif(left(q->>'help_text', 300), ''), coalesce((q->>'hidden')::boolean, false),
      coalesce((q->>'reply_contact')::boolean, false), coalesce(q->'options', '[]'::jsonb),
      nullif(q->>'max_length', '')::int, coalesce(nullif(q->>'display', ''), 'buttons'), nullif(q->>'max_choices', '')::int,
      coalesce((q->>'allow_other')::boolean, false));
    n := n + 1;
  end loop;
  update forms set title = left(btrim(p_title), 100) where id = f.id;
  return jsonb_build_object('count', n);
end $function$;

revoke all on function public.cmd_form_save(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_form_save(uuid, uuid, text, jsonb) to service_role;
