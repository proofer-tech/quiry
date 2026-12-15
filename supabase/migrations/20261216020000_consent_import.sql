-- 고객 가져오기 CSV 로 과거 동의를 이관한다(요구 52bafad6). 선행: 20261216010000, 20261206040000. 운영 적용은 사용자 승인 뒤에 한다.
-- 1) cmd_consent: 미래 시각은 거절하고, consents(지금 상태)는 occurred_at 이 더 새로운 기록만 덮는다(같으면 event id 큰 쪽).
-- 2) import_apply_extras: 작업의 consents [{item_id, kind, at, text_id}] 를 cmd_consent 로 source=import 기록한다. 가져오기 되돌리기는 동의 이력을 지우지 않는다(추가만 규칙).
-- 되돌리기 SQL: 20261216010000 의 cmd_consent 와 20261206040000 의 import_apply_extras 정의로 다시 create or replace 한다.

create or replace function public.cmd_consent(p_ws uuid, p_actor uuid, p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb := coalesce(p_args, '{}'); v_id uuid; v_ev bigint; v_kind text; v_src text; v_meta jsonb; v_occ timestamptz; v_text uuid; v_item uuid; v_contact uuid; v_eff date;
  actor jsonb := jsonb_build_object('type', 'operator', 'id', p_actor);
begin
  perform set_config('quiry.consent_cmd', '1', true);
  if p_action = 'item_seed' then
    -- 기본 템플릿 4개를 없는 것만 만든다(워크스페이스 만들 때의 시드와 같은 함수). 이미 있으면 건너뛴다.
    perform consent_seed_items(p_ws);
    return jsonb_build_object('count', (select count(*) from consent_items where workspace_id = p_ws and template_key is not null));
  elsif p_action = 'item_create' then
    if coalesce(btrim(a->>'name'), '') = '' then raise exception '항목 이름이 비었어요' using errcode = 'P0001'; end if;
    insert into consent_items (workspace_id, name) values (p_ws, btrim(a->>'name')) returning id into v_id;
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', v_id);
  elsif p_action = 'text_create' then
    insert into consent_texts (workspace_id, item_id, effective_on, seq, body, body_sha256, deploy_note)
    values (p_ws, (a->>'item_id')::uuid, (a->>'effective_on')::date,
      coalesce((select max(seq) + 1 from consent_texts where item_id = (a->>'item_id')::uuid and effective_on = (a->>'effective_on')::date), 1),
      a->>'body', '', a->>'deploy_note') returning id into v_id;
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', v_id);
  elsif p_action = 'text_update' then
    update consent_texts set body = a->>'body' where workspace_id = p_ws and id = (a->>'text_id')::uuid;
    if not found then raise exception '동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', a->>'text_id');
  elsif p_action = 'text_publish' then
    -- 배포 메모는 필수다(D24). 메모는 내부용이라 공개 응답에는 싣지 않는다(D25).
    if coalesce(btrim(a->>'deploy_note'), '') = '' then raise exception '배포 메모가 비었어요' using errcode = 'P0001'; end if;
    -- 시행일(effective_on)을 주면 초안의 시행일을 그 날로 바꾼다. 과거 날짜도 되고(과거 약관 이관), 배포 시각은 항상 지금이다.
    -- 같은 시행일의 다음 순번을 새로 매겨 버전 이름이 겹치지 않게 한다. 배포한 문구는 이 갱신이 거절된다.
    if coalesce(a->>'effective_on', '') <> '' then
      update consent_texts t set effective_on = (a->>'effective_on')::date,
        seq = coalesce((select max(o.seq) + 1 from consent_texts o where o.item_id = t.item_id and o.effective_on = (a->>'effective_on')::date and o.id <> t.id), 1)
        where t.workspace_id = p_ws and t.id = (a->>'text_id')::uuid and t.published_at is null and t.effective_on is distinct from (a->>'effective_on')::date;
    end if;
    update consent_texts set published_at = now(), deploy_note = btrim(a->>'deploy_note'), published_by = p_actor
      where workspace_id = p_ws and id = (a->>'text_id')::uuid and published_at is null returning item_id, effective_on into v_item, v_eff;
    if not found then raise exception '배포할 동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
    perform emit_event(p_ws, 'consent.text_published', 'consent_text', (a->>'text_id')::uuid, actor,
      jsonb_build_object('item_id', v_item, 'effective_on', v_eff, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', a->>'text_id');
  elsif p_action in ('grant', 'withdraw', 'manual') then
    v_kind := case when p_action = 'withdraw' then 'withdrawn' else 'granted' end;
    v_item := (a->>'item_id')::uuid; v_contact := (a->>'contact_id')::uuid; v_text := nullif(a->>'text_id', '')::uuid;
    v_meta := coalesce(a->'meta', '{}');
    v_src := coalesce(nullif(a->>'source', ''), case when p_action = 'manual' then 'manual' else 'operator' end);
    if p_action = 'manual' then
      if coalesce(btrim(a->>'path'), '') = '' or coalesce(btrim(a->>'evidence'), '') = '' then
        raise exception '직접 입력은 경로와 증빙이 모두 있어야 해요' using errcode = 'P0001';
      end if;
      v_meta := v_meta || jsonb_build_object('path', btrim(a->>'path'), 'evidence', btrim(a->>'evidence'));
    end if;
    if not exists (select 1 from consent_items where workspace_id = p_ws and id = v_item) then
      raise exception '동의 항목을 찾을 수 없어요' using errcode = 'P0002';
    end if;
    if v_text is not null and not exists (select 1 from consent_texts where workspace_id = p_ws and id = v_text and item_id = v_item) then
      raise exception '동의 문구가 항목과 맞지 않아요' using errcode = 'P0001';
    end if;
    v_occ := coalesce(nullif(a->>'occurred_at', '')::timestamptz, now());
    if v_occ > now() then raise exception '미래 시각은 기록할 수 없어요' using errcode = 'P0001'; end if;
    insert into consent_events (workspace_id, contact_id, item_id, text_id, kind, source, meta, occurred_at)
    values (p_ws, v_contact, v_item, v_text, v_kind, v_src, v_meta, v_occ) returning id into v_ev;
    insert into consents (workspace_id, contact_id, item_id, status, text_id, event_id, updated_at)
    values (p_ws, v_contact, v_item, v_kind, v_text, v_ev, now())
    on conflict (workspace_id, contact_id, item_id) do update
      set status = excluded.status, text_id = excluded.text_id, event_id = excluded.event_id, updated_at = excluded.updated_at
      where (select (e.occurred_at, e.id) from consent_events e where e.id = consents.event_id) <= (v_occ, v_ev);
    perform emit_event(p_ws, 'consent.' || (case when v_kind = 'granted' then 'granted' else 'withdrawn' end), 'contact', v_contact, actor,
      jsonb_build_object('item_id', v_item, 'text_id', v_text, 'event_id', v_ev, 'source', v_src, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('event_id', v_ev, 'status', v_kind);
  end if;
  raise exception '알 수 없는 동의 동작이에요' using errcode = 'P0001';
end $$;
revoke all on function public.cmd_consent(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_consent(uuid, uuid, text, jsonb) to service_role;

create or replace function public.import_apply_extras(p_import uuid, p_account uuid, p_cid uuid, op jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i imports; n text; k text; v text; tg jsonb; tid uuid; d contact_field_defs; v_old text; w uuid;
  v_tags jsonb := '[]'::jsonb; v_changes jsonb := '[]'::jsonb; v_fb jsonb := '{}'::jsonb; v_fa jsonb := '{}'::jsonb; v_sites int := 0; c jsonb; v_text uuid;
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
        'meta', jsonb_build_object('imported', true, 'import_id', i.id)));
  end loop;
  return jsonb_build_object('tags', v_tags, 'changes', v_changes, 'fbefore', v_fb, 'fafter', v_fa, 'sites', v_sites);
end $$;

revoke all on function public.import_apply_extras(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_apply_extras(uuid, uuid, uuid, jsonb) to service_role;
