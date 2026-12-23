-- 과거 동의 이관 작업(consents)의 선택 키 meta {path, evidence}를 동의 이벤트 meta 에 싣는다. 스티비 구독자 파일에서 수신동의일 없이 옮기는 동의의 증빙에 쓴다.
-- 선행: 20261223070000_import_mail_off.sql. 운영 적용은 사용자 승인 뒤에 한다.
-- 되돌리기 SQL: 20261223070000 의 import_apply_extras 정의로 다시 create or replace 한다.

create or replace function public.import_apply_extras(p_import uuid, p_account uuid, p_cid uuid, op jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; n text; k text; v text; tg jsonb; tid uuid; d contact_field_defs; v_old text; w uuid;
  v_tags jsonb := '[]'::jsonb; v_changes jsonb := '[]'::jsonb; v_fb jsonb := '{}'::jsonb; v_fa jsonb := '{}'::jsonb; v_sites int := 0; c jsonb; v_text uuid; v_off timestamptz;
begin
  select * into i from imports where id = p_import;
  for n in select btrim(x) from jsonb_array_elements_text(coalesce(op->'tags', '[]'::jsonb)) x loop
    if n = '' or char_length(n) > 40 then continue; end if;
    tg := contact_tag_ensure(p_account, i.workspace_id, n);
    tid := (tg->>'id')::uuid;
    if (tg->>'created')::boolean then update contact_tags set import_id = i.id where id = tid; end if;
    insert into contact_tag_links (contact_id, tag_id, workspace_id, import_id) values (p_cid, tid, i.workspace_id, i.id) on conflict do nothing;
    if found then v_tags := v_tags || jsonb_build_object('id', tid, 'name', tg->>'name'); end if;
  end loop;

  for k, v in select key, btrim(value #>> '{}') from jsonb_each(coalesce(op->'fields', '{}'::jsonb)) loop
    if coalesce(v, '') = '' then continue; end if;
    if k like 'n:%' then
      n := btrim(substr(k, 3));
      if n = '' or char_length(n) > 40 then continue; end if;
      select * into d from contact_field_defs where workspace_id = i.workspace_id and lower(name) = lower(n) and deleted_at is null;
      if not found then
        perform pg_advisory_xact_lock(hashtext('contact_field:' || i.workspace_id::text));
        select * into d from contact_field_defs where workspace_id = i.workspace_id and lower(name) = lower(n) and deleted_at is null;
        if not found then
          insert into contact_field_defs (workspace_id, name, kind, position, import_id)
          values (i.workspace_id, n, 'text', coalesce((select max(position) + 1 from contact_field_defs where workspace_id = i.workspace_id and deleted_at is null), 0), i.id)
          returning * into d;
          perform emit_event(i.workspace_id, 'contact_field.created', 'workspace', i.workspace_id, jsonb_build_object('type','operator','id',p_account),
            jsonb_build_object('field_id', d.id, 'name', d.name, 'kind', d.kind, 'visibility', 'internal', 'imported', true, 'import_id', i.id));
        end if;
      end if;
    else
      if k !~ '^[0-9a-f-]{36}$' then continue; end if;
      select * into d from contact_field_defs where id = k::uuid and workspace_id = i.workspace_id and deleted_at is null;
      if not found then continue; end if;
    end if;
    if not contact_field_valid(d.kind, d.options, v) then continue; end if;
    select value into v_old from contact_field_values where contact_id = p_cid and field_id = d.id;
    if v_old is not distinct from v then continue; end if;
    insert into contact_field_values (contact_id, field_id, workspace_id, value, import_id) values (p_cid, d.id, i.workspace_id, v, i.id)
    on conflict (contact_id, field_id) do update set value = excluded.value, updated_at = now(), import_id = excluded.import_id;
    v_changes := v_changes || jsonb_build_object('field_id', d.id, 'name', d.name, 'before', v_old, 'after', v);
    v_fb := v_fb || jsonb_build_object(d.id::text, v_old);
    v_fa := v_fa || jsonb_build_object(d.id::text, v);
  end loop;

  for w in select (jsonb_array_elements_text(coalesce(op->'sites', '[]'::jsonb)))::uuid loop
    if not exists (select 1 from widgets where id = w and workspace_id = i.workspace_id) then continue; end if;
    insert into contact_sites (contact_id, widget_id, workspace_id, import_id) values (p_cid, w, i.workspace_id, i.id) on conflict do nothing;
    if found then v_sites := v_sites + 1; end if;
  end loop;
  -- 과거 동의 이관: 항목은 이 워크스페이스 것이어야 하고 문구는 그 항목 것이어야 한다. 미래 시각은 앱이 줄 단계에서 거르고 DB 도 거절한다
  for c in select * from jsonb_array_elements(coalesce(op->'consents', '[]'::jsonb)) loop
    v_text := nullif(c->>'text_id', '')::uuid;
    perform cmd_consent(i.workspace_id, p_account, case when c->>'kind' = 'withdrawn' then 'withdraw' else 'grant' end,
      jsonb_build_object('contact_id', p_cid, 'item_id', c->>'item_id', 'text_id', v_text, 'source', 'import', 'occurred_at', c->>'at',
        'meta', jsonb_build_object('imported', true, 'import_id', i.id) || jsonb_strip_nulls(jsonb_build_object('path', left(c->'meta'->>'path', 100), 'evidence', left(c->'meta'->>'evidence', 300)))));
  end loop;
  -- 발송 메일 안 받음: 안 받음 줄만 끈다. 이미 끈 고객은 그대로 두므로(시각도 안 바꾼다) 가져오기가 끈 메일을 다시 켜는 일은 없다
  if jsonb_typeof(op->'mail_off') = 'object' then
    update contacts set send_mail_off_at = coalesce(nullif(op->'mail_off'->>'at', '')::timestamptz, now())
      where id = p_cid and send_mail_off_at is null returning send_mail_off_at into v_off;
  end if;
  return jsonb_build_object('mail_off', to_jsonb(v_off), 'tags', v_tags, 'changes', v_changes, 'fbefore', v_fb, 'fafter', v_fa, 'sites', v_sites);
end $$;

revoke all on function public.import_apply_extras(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_apply_extras(uuid, uuid, uuid, jsonb) to service_role;
