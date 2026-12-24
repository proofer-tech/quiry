-- 게시한 판에 나중에 고객 고지 붙이기(요구 42243549, 티켓 6afb3a3e). DB만 한다. 메일 예약은 후속 티켓이다. 선행: 20261218010000_consent_posted_on.sql.
-- 1) consent_texts.notice_message(text, null 허용, 3000자 이하): 고객 안내문. text_publish 가 args.notice_message 를 받아 저장한다.
-- 2) consent_texts_guard: 배포한 행도 quiry.notice_fix 표지가 있고 notify, notify_unfavorable, notify_at, notice_message 외 모든 열이 그대로일 때만 통과시킨다.
-- 3) cmd_consent text_notify: notify=none 으로 게시했고 시행일이 오늘(한국)보다 뒤인 판에만 고지를 붙인다. 날짜 규칙은 게시와 같다(7일 전, 불리한 변경 30일 전 10시).
--    send_at 이 없으면 규칙 시각, "now" 또는 ISO 시각이면 지금부터 규칙 시각까지만 받는다(늦으면 notify_too_close, 이미 지났으면 지금). 규칙 시각이 이미 지났으면 notify_too_close.
--    거절: notice_exists(이미 고지됨), text_not_published, text_effective_passed, notice_message_too_long. 이벤트 consent.text_notice_scheduled(internal).
-- 되돌리는 SQL(데이터가 없을 때만): alter table public.consent_texts drop column notice_message; consent_texts_guard 는 20261214120400, cmd_consent 는 20261218010000 의 정의를 다시 적용한다.

alter table public.consent_texts add column if not exists notice_message text check (notice_message is null or char_length(notice_message) <= 3000);
comment on column public.consent_texts.notice_message is '고객 안내문(최대 3000자). 빈 줄은 문단, "- " 줄은 목록, 마크다운 링크와 https 주소는 링크, 그 밖의 HTML 은 글자 그대로';

create or replace function public.consent_texts_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.published_at is not null and pg_trigger_depth() < 2 then
      raise exception '배포한 동의 문구는 지울 수 없어요' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.published_at is not null then
    if coalesce(current_setting('quiry.version_fix', true), '') = '1'
       and (to_jsonb(new) - 'version') is not distinct from (to_jsonb(old) - 'version') then
      new.version := to_char(new.effective_on, 'YYYYMMDD') || '-' || new.seq::text;
      return new;
    end if;
    if coalesce(current_setting('quiry.notice_fix', true), '') = '1'
       and (to_jsonb(new) - 'notify' - 'notify_unfavorable' - 'notify_at' - 'notice_message')
           is not distinct from (to_jsonb(old) - 'notify' - 'notify_unfavorable' - 'notify_at' - 'notice_message') then
      return new;
    end if;
    raise exception '배포한 동의 문구는 고칠 수 없어요' using errcode = 'P0001';
  end if;
  if new.published_at is not null and coalesce(btrim(new.deploy_note), '') = '' then
    raise exception '배포 메모가 비었어요' using errcode = 'P0001';
  end if;
  new.version := to_char(new.effective_on, 'YYYYMMDD') || '-' || new.seq::text;
  new.body_sha256 := encode(sha256(convert_to(new.body, 'UTF8')), 'hex');
  return new;
end $$;

create or replace function public.cmd_consent(p_ws uuid, p_actor uuid, p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb := coalesce(p_args, '{}'); v_id uuid; v_ev bigint; v_kind text; v_src text; v_meta jsonb; v_occ timestamptz; v_text uuid; v_item uuid; v_contact uuid; v_eff date; v_notify text; v_unf boolean := false; v_at timestamptz; v_on date; v_seq int; v_post date; v_key text; v_msg text; v_pub timestamptz; v_n text; v_send timestamptz;
  actor jsonb := jsonb_build_object('type', 'operator', 'id', p_actor);
begin
  perform set_config('quiry.consent_cmd', '1', true);
  if p_action = 'item_seed' then
    -- 기본 템플릿 4개를 없는 것만 만든다(사이트 만들 때의 시드와 같은 함수). site_id 를 주면 그 사이트만, 없으면 워크스페이스의 모든 사이트. 이미 있으면 건너뛴다.
    if coalesce(a->>'site_id', '') <> '' then
      if not exists (select 1 from widgets where workspace_id = p_ws and id = (a->>'site_id')::uuid) then raise exception 'site_not_found' using errcode = 'P0002'; end if;
      perform consent_seed_widget((a->>'site_id')::uuid);
      return jsonb_build_object('count', (select count(*) from consent_items where workspace_id = p_ws and widget_id = (a->>'site_id')::uuid and template_key is not null));
    end if;
    perform consent_seed_items(p_ws);
    return jsonb_build_object('count', (select count(*) from consent_items where workspace_id = p_ws and template_key is not null));
  elsif p_action = 'item_create' then
    if coalesce(btrim(a->>'name'), '') = '' then raise exception '항목 이름이 비었어요' using errcode = 'P0001'; end if;
    if coalesce(a->>'site_id', '') = '' then raise exception 'site_required' using errcode = 'P0001'; end if;
    if not exists (select 1 from widgets where workspace_id = p_ws and id = (a->>'site_id')::uuid) then raise exception 'site_not_found' using errcode = 'P0002'; end if;
    insert into consent_items (workspace_id, widget_id, name) values (p_ws, (a->>'site_id')::uuid, btrim(a->>'name')) returning id into v_id;
    select key into v_key from widgets where workspace_id = p_ws and id = (a->>'site_id')::uuid;
    perform emit_event(p_ws, 'consent.item_created', 'consent_item', v_id, actor,
      jsonb_build_object('item_id', v_id, 'site', v_key, 'template_key', null, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', v_id);
  elsif p_action = 'text_create' then
    insert into consent_texts (workspace_id, item_id, effective_on, seq, body, body_sha256, deploy_note)
    values (p_ws, (a->>'item_id')::uuid, (a->>'effective_on')::date,
      coalesce((select max(seq) + 1 from consent_texts where item_id = (a->>'item_id')::uuid and effective_on = (a->>'effective_on')::date), 1),
      a->>'body', '', a->>'deploy_note') returning id, item_id, effective_on, seq into v_id, v_item, v_eff, v_seq;
    perform emit_event(p_ws, 'consent.text_created', 'consent_text', v_id, actor,
      jsonb_build_object('item_id', v_item, 'text_id', v_id, 'effective_on', v_eff, 'seq', v_seq, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', v_id);
  elsif p_action = 'text_update' then
    update consent_texts set body = a->>'body' where workspace_id = p_ws and id = (a->>'text_id')::uuid
      returning item_id, effective_on, seq into v_item, v_eff, v_seq;
    if not found then raise exception '동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
    perform emit_event(p_ws, 'consent.text_updated', 'consent_text', (a->>'text_id')::uuid, actor,
      jsonb_build_object('item_id', v_item, 'text_id', (a->>'text_id')::uuid, 'effective_on', v_eff, 'seq', v_seq, 'visibility', 'internal'));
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
    -- 고객에게 알리기: 알리면 시행일 7일 전(불리한 변경은 30일 전) 오전 10시(한국 시각)에 보낸다. 그 날이 이미 지났으면 거절한다.
    v_notify := coalesce(nullif(a->>'notify', ''), 'none');
    if v_notify not in ('none', 'consenters') then raise exception '알림 선택이 올바르지 않아요' using errcode = 'P0001'; end if;
    if v_notify = 'consenters' then
      v_unf := coalesce((a->>'unfavorable')::boolean, false);
      select effective_on into v_eff from consent_texts where workspace_id = p_ws and id = (a->>'text_id')::uuid and published_at is null;
      if not found then raise exception '배포할 동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
      v_on := v_eff - case when v_unf then 30 else 7 end;
      if v_on < (now() at time zone 'Asia/Seoul')::date then raise exception 'notify_too_close' using errcode = 'P0001'; end if;
      v_at := greatest(now(), (v_on::timestamp + interval '10 hours') at time zone 'Asia/Seoul');
    end if;
    -- 게시일(posted_on): 비우면 배포일(published_at 의 한국 날짜)로 읽는다. 오늘 이후와 시행일 이후는 거절한다.
    v_post := nullif(a->>'posted_on', '')::date;
    if v_post is not null and v_post > (now() at time zone 'Asia/Seoul')::date then raise exception 'posted_on_future' using errcode = 'P0001'; end if;
    v_msg := nullif(btrim(a->>'notice_message'), '');
    if char_length(coalesce(v_msg, '')) > 3000 then raise exception 'notice_message_too_long' using errcode = 'P0001'; end if;
    update consent_texts set published_at = now(), deploy_note = btrim(a->>'deploy_note'), published_by = p_actor,
        notify = v_notify, notify_unfavorable = v_unf, notify_at = v_at, posted_on = v_post, notice_message = v_msg
      where workspace_id = p_ws and id = (a->>'text_id')::uuid and published_at is null returning item_id, effective_on into v_item, v_eff;
    if not found then raise exception '배포할 동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
    if v_post is not null and v_post > v_eff then raise exception 'posted_on_after_effective' using errcode = 'P0001'; end if;
    perform emit_event(p_ws, 'consent.text_published', 'consent_text', (a->>'text_id')::uuid, actor,
      jsonb_build_object('item_id', v_item, 'effective_on', v_eff, 'notify', v_notify, 'unfavorable', v_unf, 'notify_at', v_at, 'posted_on', v_post, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', a->>'text_id', 'item_id', v_item, 'effective_on', v_eff, 'notify', v_notify, 'notify_at', v_at);
  elsif p_action = 'text_notify' then
    -- 알리지 않고 게시한 시행 전 판에 고지를 붙인다. 본문, 시행일, 버전, 해시는 그대로다.
    v_unf := coalesce((a->>'unfavorable')::boolean, false);
    v_msg := nullif(btrim(a->>'notice_message'), '');
    if v_msg is null then v_msg := nullif(btrim(a->>'message'), ''); end if;
    if char_length(coalesce(v_msg, '')) > 3000 then raise exception 'notice_message_too_long' using errcode = 'P0001'; end if;
    select effective_on, published_at, notify into v_eff, v_pub, v_n from consent_texts where workspace_id = p_ws and id = (a->>'text_id')::uuid for update;
    if not found then raise exception '동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
    if v_pub is null then raise exception 'text_not_published' using errcode = 'P0001'; end if;
    if v_n = 'consenters' then raise exception 'notice_exists' using errcode = 'P0001'; end if;
    if v_eff <= (now() at time zone 'Asia/Seoul')::date then raise exception 'text_effective_passed' using errcode = 'P0001'; end if;
    v_on := v_eff - case when v_unf then 30 else 7 end;
    if v_on < (now() at time zone 'Asia/Seoul')::date then raise exception 'notify_too_close' using errcode = 'P0001'; end if;
    v_at := greatest(now(), (v_on::timestamp + interval '10 hours') at time zone 'Asia/Seoul');
    if coalesce(a->>'send_at', '') <> '' then
      v_send := case when a->>'send_at' = 'now' then now() else greatest(now(), (a->>'send_at')::timestamptz) end;
      if v_send > v_at then raise exception 'notify_too_close' using errcode = 'P0001'; end if;
      v_at := v_send;
    end if;
    perform set_config('quiry.notice_fix', '1', true);
    update consent_texts set notify = 'consenters', notify_unfavorable = v_unf, notify_at = v_at, notice_message = v_msg
      where workspace_id = p_ws and id = (a->>'text_id')::uuid returning item_id into v_item;
    perform set_config('quiry.notice_fix', '', true);
    perform emit_event(p_ws, 'consent.text_notice_scheduled', 'consent_text', (a->>'text_id')::uuid, actor,
      jsonb_build_object('item_id', v_item, 'notify_at', v_at, 'unfavorable', v_unf, 'has_message', v_msg is not null, 'visibility', 'internal'));
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('id', a->>'text_id', 'item_id', v_item, 'effective_on', v_eff, 'notify', 'consenters', 'notify_at', v_at);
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
