-- 다른 사이트의 약관 항목을 초안으로 가져온다(요구 8c1cc9ff). 선행: 20261217010000_consent_items_site.sql. 운영 적용은 사람이 하고, 01466b5b 다음에 적용한다.
-- cmd_consent_import(p_ws, p_actor, p_from, p_to, p_items, p_overwrite): 원본 사이트 항목의 최신 배포 문구를 대상 사이트의 초안으로 복사한다.
--  대상에 같은 template_key 항목이 없으면(또는 직접 만든 항목이면) 새 항목과 초안을 만들고, 있으면 그 항목의 초안으로 넣는다.
--  이미 초안이 있는 항목은 p_overwrite(원본 항목 id)에 든 경우에만 그 초안 본문을 바꾸고, 아니면 건너뛴다(skipped).
--  오류 코드: same_site, site_not_found, item_not_found(원본 사이트 항목이 아님), item_not_published(배포한 적 없음). 하나라도 오류면 전체가 취소된다.
--  동의 기록, 배포 기록, 쓰는 곳(폼, 발송)은 가져오지 않는다. 문구 본문만 복사한다.
-- 이벤트: 새 항목이면 consent.item_created(site, template_key, copied_from), 새 초안이면 consent.text_created, 덮어쓰면 consent.text_updated. 둘 다 copied_from_text 를 싣는다.
-- 되돌리기: drop function public.cmd_consent_import(uuid, uuid, uuid, uuid, uuid[], uuid[]);

create or replace function public.cmd_consent_import(p_ws uuid, p_actor uuid, p_from uuid, p_to uuid, p_items uuid[], p_overwrite uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  actor jsonb := jsonb_build_object('type', 'operator', 'id', p_actor);
  v_to_key text; src record; src_text record; tgt uuid; v_new boolean; draft uuid; v_id uuid; v_seq int; v_day date := (now() at time zone 'Asia/Seoul')::date;
  res jsonb := '[]'; st text;
begin
  if p_from = p_to then raise exception 'same_site' using errcode = 'P0001'; end if;
  select key into v_to_key from widgets where workspace_id = p_ws and id = p_to;
  if v_to_key is null or not exists (select 1 from widgets where workspace_id = p_ws and id = p_from) then raise exception 'site_not_found' using errcode = 'P0002'; end if;
  if coalesce(array_length(p_items, 1), 0) = 0 then raise exception 'items_required' using errcode = 'P0001'; end if;
  perform set_config('quiry.consent_cmd', '1', true);
  for src in select i.id, i.name, i.template_key from unnest(p_items) u(id) left join consent_items i on i.id = u.id and i.workspace_id = p_ws and i.widget_id = p_from loop
    if src.id is null then raise exception 'item_not_found' using errcode = 'P0002'; end if;
    select t.id, t.body into src_text from consent_texts t where t.item_id = src.id and t.published_at is not null order by t.effective_on desc, t.seq desc limit 1;
    if src_text.id is null then raise exception 'item_not_published' using errcode = 'P0001'; end if;
    tgt := null;
    if src.template_key is not null then select id into tgt from consent_items where widget_id = p_to and template_key = src.template_key; end if;
    v_new := tgt is null;
    if v_new then
      insert into consent_items (workspace_id, widget_id, template_key, name) values (p_ws, p_to, src.template_key, src.name) returning id into tgt;
      perform emit_event(p_ws, 'consent.item_created', 'consent_item', tgt, actor,
        jsonb_build_object('item_id', tgt, 'site', v_to_key, 'template_key', src.template_key, 'copied_from', src.id, 'visibility', 'internal'));
    end if;
    select id into draft from consent_texts where item_id = tgt and published_at is null order by created_at desc limit 1;
    if draft is null then
      v_seq := coalesce((select max(seq) + 1 from consent_texts where item_id = tgt and effective_on = v_day), 1);
      insert into consent_texts (workspace_id, item_id, effective_on, seq, body, body_sha256) values (p_ws, tgt, v_day, v_seq, src_text.body, '') returning id into v_id;
      perform emit_event(p_ws, 'consent.text_created', 'consent_text', v_id, actor,
        jsonb_build_object('item_id', tgt, 'text_id', v_id, 'effective_on', v_day, 'seq', v_seq, 'copied_from_text', src_text.id, 'visibility', 'internal'));
      st := case when v_new then 'created' else 'drafted' end;
    elsif src.id = any(coalesce(p_overwrite, '{}')) then
      update consent_texts set body = src_text.body where id = draft returning id into v_id;
      perform emit_event(p_ws, 'consent.text_updated', 'consent_text', v_id, actor,
        jsonb_build_object('item_id', tgt, 'text_id', v_id, 'copied_from_text', src_text.id, 'visibility', 'internal'));
      st := 'overwritten';
    else
      v_id := draft; st := 'skipped';
    end if;
    res := res || jsonb_build_object('from_item', src.id, 'item_id', tgt, 'text_id', v_id, 'status', st);
  end loop;
  perform set_config('quiry.consent_cmd', '', true);
  return jsonb_build_object('items', res);
end $$;
revoke all on function public.cmd_consent_import(uuid, uuid, uuid, uuid, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.cmd_consent_import(uuid, uuid, uuid, uuid, uuid[], uuid[]) to service_role;
