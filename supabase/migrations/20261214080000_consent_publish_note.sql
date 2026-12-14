-- 동의 문구 배포(text_publish)에 배포 메모를 필수로 하고 배포한 사람을 남긴다(D24).
-- 1) consent_texts.published_by 추가. 2) 배포 메모가 비면 어떤 경로로 배포해도 트리거가 거절한다. 3) cmd_consent 의 text_publish 가 메모와 배포자를 저장한다.
-- 20261214070000 은 배포 뒤 수정 금지라 같은 함수를 다시 정의한다. 프로덕션 적용은 사용자 승인 뒤에 한다. 선행: 20261214070000_consent_item_seed.sql.

alter table public.consent_texts add column if not exists published_by uuid;

create or replace function public.consent_texts_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.published_at is not null and pg_trigger_depth() < 2 then
      raise exception '배포한 동의 문구는 지울 수 없어요' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.published_at is not null then
    raise exception '배포한 동의 문구는 고칠 수 없어요' using errcode = 'P0001';
  end if;
  if new.published_at is not null and coalesce(btrim(new.deploy_note), '') = '' then
    raise exception '배포 메모가 비었어요' using errcode = 'P0001';
  end if;
  new.version := to_char(new.effective_on, 'YYYY-MM-DD') || '-' || new.seq::text;
  new.body_sha256 := encode(sha256(convert_to(new.body, 'UTF8')), 'hex');
  return new;
end $$;

create or replace function public.cmd_consent(p_ws uuid, p_actor uuid, p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb := coalesce(p_args, '{}'); v_id uuid; v_ev bigint; v_kind text; v_src text; v_meta jsonb; v_text uuid; v_item uuid; v_contact uuid;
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
    update consent_texts set published_at = now(), deploy_note = btrim(a->>'deploy_note'), published_by = p_actor
      where workspace_id = p_ws and id = (a->>'text_id')::uuid and published_at is null;
    if not found then raise exception '배포할 동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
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
    insert into consent_events (workspace_id, contact_id, item_id, text_id, kind, source, meta)
    values (p_ws, v_contact, v_item, v_text, v_kind, v_src, v_meta) returning id into v_ev;
    insert into consents (workspace_id, contact_id, item_id, status, text_id, event_id, updated_at)
    values (p_ws, v_contact, v_item, v_kind, v_text, v_ev, now())
    on conflict (workspace_id, contact_id, item_id) do update
      set status = excluded.status, text_id = excluded.text_id, event_id = excluded.event_id, updated_at = excluded.updated_at;
    perform emit_event(p_ws, 'consent.' || (case when v_kind = 'granted' then 'granted' else 'withdrawn' end), 'contact', v_contact, actor,
      jsonb_build_object('item_id', v_item, 'text_id', v_text, 'event_id', v_ev, 'source', v_src, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('event_id', v_ev, 'status', v_kind);
  end if;
  raise exception '알 수 없는 동의 동작이에요' using errcode = 'P0001';
end $$;
revoke all on function public.cmd_consent(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_consent(uuid, uuid, text, jsonb) to service_role;
