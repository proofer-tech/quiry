-- 폼 질문 종류 consent(약관과 동의). 설정은 form_questions.consent 에 담는다:
--   { item_id, sites: [사이트 id], channels: ["mail","sms"], night: boolean }   (마케팅 항목만 sites, channels, night 를 쓴다)
-- 동의 질문은 필수로 만들 수 없다(법적 요건: 동의를 신청의 조건으로 걸 수 없다). 항목은 이 워크스페이스 것이고 배포한 문구가 있어야 한다.
-- 프로덕션 적용은 사용자 승인 뒤에 한다. 선행: 20261214055000_consent_tables.sql.
alter table public.form_questions add column if not exists consent jsonb;
alter table public.form_questions drop constraint if exists form_questions_kind_check;
alter table public.form_questions add constraint form_questions_kind_check
  check (kind in ('name', 'email', 'phone', 'short_text', 'long_text', 'single_choice', 'multi_choice', 'consent'));
alter table public.form_questions drop constraint if exists form_questions_consent_check;
alter table public.form_questions add constraint form_questions_consent_check
  check ((kind = 'consent') = (consent is not null) and not (kind = 'consent' and required));

drop function if exists public.cmd_form_save(uuid, uuid, text, jsonb, text);
create or replace function public.cmd_form_save(p_ws uuid, p_form uuid, p_title text, p_questions jsonb, p_description text default null)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare f forms; q jsonb; k text; seen text[] := '{}'; n int := 0; c jsonb;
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
    c := case when q->>'kind' = 'consent' then q->'consent' else null end;
    if q->>'kind' = 'consent' then
      if coalesce((q->>'required')::boolean, false) then raise exception 'consent_required:%', k; end if;
      if c is null or not exists (select 1 from consent_texts t join consent_items i on i.id = t.item_id
        where i.workspace_id = p_ws and i.id = nullif(c->>'item_id', '')::uuid and t.published_at is not null) then
        raise exception 'consent_item_invalid:%', k;
      end if;
    end if;
    insert into form_questions (form_id, position, kind, key, label, required, placeholder, help_text, hidden, options, max_length, display, max_choices, allow_other, consent)
    values (f.id, n, q->>'kind', k, left(coalesce(q->>'label', ''), 200), coalesce((q->>'required')::boolean, false),
      nullif(left(q->>'placeholder', 200), ''), nullif(left(q->>'help_text', 300), ''), coalesce((q->>'hidden')::boolean, false),
      coalesce(q->'options', '[]'::jsonb),
      nullif(q->>'max_length', '')::int, coalesce(nullif(q->>'display', ''), 'buttons'), nullif(q->>'max_choices', '')::int,
      coalesce((q->>'allow_other')::boolean, false), c);
    n := n + 1;
  end loop;
  update forms set title = left(btrim(p_title), 60), description = nullif(left(btrim(coalesce(p_description, '')), 300), '') where id = f.id;
  return jsonb_build_object('count', n);
end $function$;
revoke all on function public.cmd_form_save(uuid, uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.cmd_form_save(uuid, uuid, text, jsonb, text) to service_role;
