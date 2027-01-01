-- 약관과 동의 통지를 법적 요건에 맞춘다(f16bca3c). 코드보다 먼저 적용한다. 멱등이다. 운영 적용은 사람 승인 뒤에 한다.
--   1) cmd_consent: 약관 변경 고지의 기본 시각을 하루 당긴다(8일 전, 불리하면 31일 전 10시). 게시를 허용하는 최소 기한(7일, 30일)은 그대로다.
--      이미 예약했거나 보낸 고지는 바꾸지 않는다.
--   2) cmd_send_unsub: 처리 결과, 재확인 메일의 수신 거부 링크는 그 메일에 실린 광고 문자, 야간 광고 동의도 철회한다.
--   3) cmd_consent_notice_many: 한 통에 모은 통지의 기록을 한 번에 남긴다.
--   4) ops_alerts, send_watch: 큐와 worker 를 거치지 않는 발송 정지 확인.
--   5) contacts_page: 동의 필터 '재확인 필요'에 consent_flagged 로 받은 고객을 더한다.
-- 되돌리기: cmd_consent 는 20261228010000, cmd_send_unsub 는 20261217030000, contacts_page 는 20261228050000 정의로 다시 만들고,
--   drop function public.cmd_consent_notice_many(uuid, jsonb), public.send_watch(int); drop table public.ops_alerts;

create or replace function public.cmd_consent(p_ws uuid, p_actor uuid, p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb := coalesce(p_args, '{}'); v_id uuid; v_ev bigint; v_kind text; v_src text; v_meta jsonb; v_occ timestamptz; v_text uuid; v_item uuid; v_contact uuid; v_eff date; v_notify text; v_unf boolean := false; v_at timestamptz; v_on date; v_seq int; v_post date; v_key text; v_msg text; v_pub timestamptz; v_n text; v_send timestamptz; v_why text; v_why_text text; v_import uuid; v_hist boolean := false; v_extra jsonb := '{}';
  actor jsonb := jsonb_build_object('type', 'operator', 'id', p_actor);
begin
  perform set_config('quiry.consent_cmd', '1', true);
  if p_action in ('text_publish', 'text_notify') then
    v_why := nullif(a->>'notice_reason', '');
    v_why_text := nullif(btrim(regexp_replace(coalesce(a->>'notice_reason_text', ''), '\s+', ' ', 'g')), '');
    if v_why not in ('feature', 'law', 'wording', 'custom') or (v_why = 'custom') is distinct from (v_why_text is not null) and (v_why = 'custom' or v_why_text is not null) then
      raise exception 'notice_reason_invalid' using errcode = 'P0001';
    end if;
    if char_length(coalesce(v_why_text, '')) > 200 then raise exception 'notice_reason_too_long' using errcode = 'P0001'; end if;
  end if;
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
    -- 고객에게 알리기: 알리면 시행일 8일 전(불리한 변경은 31일 전) 오전 10시(한국 시각)에 보내고, 그 시각이 지났으면 바로 보낸다. 7일 전(30일 전) 날짜가 지났으면 거절한다.
    v_notify := coalesce(nullif(a->>'notify', ''), 'none');
    if v_notify not in ('none', 'consenters') then raise exception '알림 선택이 올바르지 않아요' using errcode = 'P0001'; end if;
    if v_notify = 'consenters' then
      v_unf := coalesce((a->>'unfavorable')::boolean, false);
      select effective_on into v_eff from consent_texts where workspace_id = p_ws and id = (a->>'text_id')::uuid and published_at is null;
      if not found then raise exception '배포할 동의 문구를 찾을 수 없어요' using errcode = 'P0002'; end if;
      v_on := v_eff - case when v_unf then 30 else 7 end;
      if v_on < (now() at time zone 'Asia/Seoul')::date then raise exception 'notify_too_close' using errcode = 'P0001'; end if;
      v_at := greatest(now(), ((v_on - 1)::timestamp + interval '10 hours') at time zone 'Asia/Seoul'); -- 최소 기한(v_on)보다 하루 앞
    end if;
    -- 게시일(posted_on): 비우면 배포일(published_at 의 한국 날짜)로 읽는다. 오늘 이후와 시행일 이후는 거절한다.
    v_post := nullif(a->>'posted_on', '')::date;
    if v_post is not null and v_post > (now() at time zone 'Asia/Seoul')::date then raise exception 'posted_on_future' using errcode = 'P0001'; end if;
    v_msg := nullif(btrim(a->>'notice_message'), '');
    if char_length(coalesce(v_msg, '')) > 3000 then raise exception 'notice_message_too_long' using errcode = 'P0001'; end if;
    update consent_texts set published_at = now(), deploy_note = btrim(a->>'deploy_note'), published_by = p_actor,
        notify = v_notify, notify_unfavorable = v_unf, notify_at = v_at, posted_on = v_post, notice_message = v_msg, notice_reason = v_why, notice_reason_text = v_why_text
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
    v_at := greatest(now(), ((v_on - 1)::timestamp + interval '10 hours') at time zone 'Asia/Seoul'); -- 최소 기한(v_on)보다 하루 앞
    if coalesce(a->>'send_at', '') <> '' then
      v_send := case when a->>'send_at' = 'now' then now() else greatest(now(), (a->>'send_at')::timestamptz) end;
      if v_send > v_at then raise exception 'notify_too_close' using errcode = 'P0001'; end if;
      v_at := v_send;
    end if;
    perform set_config('quiry.notice_fix', '1', true);
    update consent_texts set notify = 'consenters', notify_unfavorable = v_unf, notify_at = v_at, notice_message = v_msg, notice_reason = v_why, notice_reason_text = v_why_text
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
    -- 가져오기 여부는 설정 quiry.import_id 로만 정한다(import_apply_extras 가 켠다). p_args, meta, source 는 믿지 않는다.
    v_import := nullif(current_setting('quiry.import_id', true), '')::uuid;
    if v_import is not null then
      -- 시각이 없던 철회는 이미 철회 상태면 넣지 않는다. 그 밖에는 고객, 항목, 종류, 시각이 같은 이력이 있으면 넣지 않는다.
      if v_kind = 'withdrawn' and coalesce((a->>'at_missing')::boolean, false) then
        select event_id into v_ev from consents where workspace_id = p_ws and contact_id = v_contact and item_id = v_item and status = 'withdrawn';
      end if;
      if v_ev is null then
        select id into v_ev from consent_events where workspace_id = p_ws and contact_id = v_contact and item_id = v_item
          and kind = v_kind and occurred_at = v_occ and undone_at is null limit 1;
      end if;
      if v_ev is not null then
        perform set_config('quiry.consent_cmd', '', true);
        return jsonb_build_object('existing', true, 'event_id', v_ev,
          'status', (select status from consents where workspace_id = p_ws and contact_id = v_contact and item_id = v_item));
      end if;
      -- 거부한 고객의 동의는 이력으로만 남긴다: 이 가져오기를 뺀 지금 상태가 철회거나, 광고 메일인데 발송 메일을 끈 고객.
      if v_kind = 'granted' then
        v_hist := coalesce((select kind from consent_events where workspace_id = p_ws and contact_id = v_contact and item_id = v_item
              and undone_at is null and not history_only and import_id is distinct from v_import
              order by occurred_at desc, id desc limit 1) = 'withdrawn', false)
          or exists (select 1 from consent_items ci join contacts c on c.workspace_id = ci.workspace_id and c.id = v_contact
              where ci.id = v_item and ci.template_key = 'marketing_email' and c.send_mail_off_at is not null);
      end if;
      v_extra := jsonb_build_object('imported', true, 'import_id', v_import) || case when v_hist then '{"history_only": true}'::jsonb else '{}'::jsonb end;
    end if;
    insert into consent_events (workspace_id, contact_id, item_id, text_id, kind, source, meta, occurred_at, import_id, history_only)
    values (p_ws, v_contact, v_item, v_text, v_kind, v_src, v_meta, v_occ, v_import, v_hist) returning id into v_ev;
    if v_hist then
      perform emit_event(p_ws, 'consent.granted', 'contact', v_contact, actor,
        jsonb_build_object('item_id', v_item, 'text_id', v_text, 'event_id', v_ev, 'source', v_src, 'visibility', 'internal') || v_extra);
      perform set_config('quiry.consent_cmd', '', true);
      return jsonb_build_object('event_id', v_ev, 'history_only', true,
        'status', (select status from consents where workspace_id = p_ws and contact_id = v_contact and item_id = v_item));
    end if;
    insert into consents (workspace_id, contact_id, item_id, status, text_id, event_id, updated_at)
    values (p_ws, v_contact, v_item, v_kind, v_text, v_ev, now())
    on conflict (workspace_id, contact_id, item_id) do update
      set status = excluded.status, text_id = excluded.text_id, event_id = excluded.event_id, updated_at = excluded.updated_at
      where (select (e.occurred_at, e.id) from consent_events e where e.id = consents.event_id) <= (v_occ, v_ev);
    perform emit_event(p_ws, 'consent.' || (case when v_kind = 'granted' then 'granted' else 'withdrawn' end), 'contact', v_contact, actor,
      jsonb_build_object('item_id', v_item, 'text_id', v_text, 'event_id', v_ev, 'source', v_src, 'visibility', 'internal') || v_extra);
    perform set_config('quiry.consent_cmd', '', true);
    return jsonb_build_object('event_id', v_ev, 'status', v_kind);
  end if;
  raise exception '알 수 없는 동의 동작이에요' using errcode = 'P0001';
end $$;
revoke all on function public.cmd_consent(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_consent(uuid, uuid, text, jsonb) to service_role;

-- ---- 수신 거부 링크 ----
create or replace function public.cmd_send_unsub(p_recipient text, p_off boolean, p_meta jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare r send_recipients; v_site uuid; v_item record; v_status text;
begin
  select * into r from send_recipients where id = p_recipient;
  if not found then raise exception 'recipient_not_found' using errcode = 'P0002'; end if;
  select widget_id into v_site from sends where id = r.send_id;
  update send_recipients set unsub_at = case when p_off then coalesce(unsub_at, now()) end where id = r.id;
  if r.contact_id is not null then
    perform cmd_send_pref(r.workspace_id, jsonb_build_object('type', 'contact', 'id', r.contact_id), r.contact_id, 'mail', p_off, 'link');
    perform send_unsub_consent(r.workspace_id, r.contact_id, p_off, p_meta, v_site);
    -- 처리 결과, 재확인 메일에 실린 광고 문자, 야간 광고 동의도 같이 철회한다(메일 항목은 위에서 했다). 되돌리기는 이 링크로 철회한 것만.
    for v_item in select distinct n.item_id from consent_notices n join consent_items i on i.id = n.item_id
      where n.recipient_id = r.id and n.kind in ('result', 'reconfirm') and i.template_key in ('marketing_sms', 'night_ad') loop
      select c.status into v_status from consents c where c.workspace_id = r.workspace_id and c.contact_id = r.contact_id and c.item_id = v_item.item_id;
      if p_off and v_status is distinct from 'granted' then continue; end if;
      if not p_off and (v_status is distinct from 'withdrawn' or not exists (select 1 from consents c join consent_events e on e.id = c.event_id
          where c.workspace_id = r.workspace_id and c.contact_id = r.contact_id and c.item_id = v_item.item_id and e.source = 'unsub_link')) then continue; end if;
      perform cmd_consent(r.workspace_id, '00000000-0000-0000-0000-000000000000', case when p_off then 'withdraw' else 'grant' end,
        jsonb_build_object('contact_id', r.contact_id, 'item_id', v_item.item_id, 'source', case when p_off then 'unsub_link' else 'unsub_undo' end, 'meta', coalesce(p_meta, '{}')));
    end loop;
  end if;
  return jsonb_build_object('workspace_id', r.workspace_id, 'email', r.email, 'off', p_off);
end $$;
revoke all on function public.cmd_send_unsub(text, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_send_unsub(text, boolean, jsonb) to service_role;

-- ---- 통지 기록 여러 건 ----
create or replace function public.cmd_consent_notice_many(p_ws uuid, p_rows jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare a jsonb; n int := 0;
begin
  for a in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    begin
      perform cmd_consent_notice(p_ws, null, 'record', a);
      n := n + 1;
    exception when unique_violation then null; -- 이미 보낸 안내
    end;
  end loop;
  return n;
end $$;
revoke all on function public.cmd_consent_notice_many(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.cmd_consent_notice_many(uuid, jsonb) to service_role;

-- ---- 발송 정지 확인 ----
-- 같은 문제를 반복해서 알리지 않게 마지막으로 알린 시각을 둔다
create table if not exists public.ops_alerts (key text primary key, alerted_at timestamptz not null default now());
alter table public.ops_alerts enable row level security;
grant select, insert, update, delete on public.ops_alerts to service_role;

-- 읽기만 한다. queues: 읽을 수 있게 된 지 p_minutes 분이 지난 큐 메시지(예약이나 이월로 뒤로 미룬 것은 vt 가 미래라 세지 않는다).
-- mails: 예약 시각을 p_minutes 분 넘긴 약관 메일(변경 고지, 처리 결과, 재확인). 이월, 크레딧 부족, 정지 때문이어도 법정 기한이 있어 센다.
-- notices: 고지를 걸었는데 예약 발송이 만들어지지 않은 판(보낼 수 있는 동의자가 있을 때, 최근 7일).
create or replace function public.send_watch(p_minutes int default 30)
returns jsonb language sql stable security definer set search_path = public, pgmq as $$
  select jsonb_build_object(
    'queues', coalesce((select jsonb_agg(q) from (
      select 'events' as queue, count(*) as count, min(vt) as oldest from pgmq.q_events where vt < now() - make_interval(mins => p_minutes) having count(*) > 0
      union all
      select 'jobs', count(*), min(vt) from pgmq.q_jobs where vt < now() - make_interval(mins => p_minutes) having count(*) > 0) q), '[]'),
    'mails', coalesce((select jsonb_agg(m) from (
      select s.id, w.slug as workspace, s.group_kind as kind, s.scheduled_at, count(r.id) as waiting,
        case when w.send_paused then 'paused' when s.carried_at is not null then 'carried' else 'late' end as reason
      from sends s join workspaces w on w.id = s.workspace_id join send_recipients r on r.send_id = s.id and r.status in ('queued', 'sending')
      where s.group_kind is not null and s.deleted_at is null and s.status in ('scheduled', 'sending') and s.scheduled_at < now() - make_interval(mins => p_minutes)
      group by s.id, w.slug, w.send_paused) m), '[]'),
    'notices', coalesce((select jsonb_agg(n) from (
      select t.id, w.slug as workspace, t.notify_at from consent_texts t
        join workspaces w on w.id = t.workspace_id join consent_items i on i.id = t.item_id
      where t.notify = 'consenters' and t.published_at is not null
        and t.notify_at < now() - make_interval(mins => p_minutes) and t.notify_at > now() - interval '7 days'
        and not exists (select 1 from sends s where s.workspace_id = t.workspace_id and s.group_kind = 'change' and s.group_key = t.id::text)
        and exists (select 1 from consents c join contacts p on p.id = c.contact_id join contact_identities d on d.contact_id = c.contact_id and d.kind = 'email'
          where c.workspace_id = t.workspace_id and c.item_id = t.item_id and c.status = 'granted' and d.bounced_at is null
            and (p.send_mail_off_at is null or coalesce(i.template_key, '') not in ('marketing_email', 'marketing_sms', 'night_ad')))) n), '[]'));
$$;
revoke all on function public.send_watch(int) from public, anon, authenticated;
grant execute on function public.send_watch(int) to service_role;

-- 고객 목록 동의 필터 '재확인 필요'에 직접 챙길 고객을 더한다(20261228050000 의 함수에 consent_flagged 만 더한 것). send_pick 은 이 함수를 부른다.
create or replace function public.contacts_page(p_ws uuid, p jsonb) returns jsonb
language plpgsql stable set search_path = public
-- 고객을 한꺼번에 가져온 직후처럼 통계가 없으면 계획기가 행 수를 1로 보고 중첩 루프를 골라 1만 명에서 60초를 넘긴다. 모든 조인이 같음 조건이라 끈다
set enable_nestloop = off as $$
declare
  -- 권한 범위. contact_sites 가 null 이면 전체, conv 가 null 이면 문의를 볼 수 없다
  v_cscope uuid[] := case when jsonb_typeof(p->'contact_sites') = 'array' then array(select jsonb_array_elements_text(p->'contact_sites'))::uuid[] end;
  v_conv boolean := jsonb_typeof(p->'conv') = 'object';
  v_call boolean := coalesce((p->'conv'->>'all')::boolean, false);
  v_csites uuid[] := array(select jsonb_array_elements_text(coalesce(p->'conv'->'sites', '[]')))::uuid[];
  v_cnull boolean := coalesce((p->'conv'->>'null')::boolean, false);
  v_msites uuid[] := array(select jsonb_array_elements_text(coalesce(p->'conv'->'mine_sites', '[]')))::uuid[];
  v_mnull boolean := coalesce((p->'conv'->>'mine_null')::boolean, false);
  v_me uuid := (p->>'account')::uuid;
  v_pii boolean := coalesce((p->>'pii')::boolean, false);
  v_send boolean := coalesce((p->>'send')::boolean, false);
  v_imp uuid := (p->>'imp')::uuid;
  -- 조건
  v_q text := nullif(p->>'q', '');
  v_phone text := p->>'phone';
  v_like text := p->>'msg_like';
  v_view text := coalesce(p->>'view', 'all');
  v_sites text[] := array(select jsonb_array_elements_text(coalesce(p->'sites', '[]')));
  v_status text[] := array(select jsonb_array_elements_text(coalesce(p->'status', '[]')));
  v_who text[] := array(select jsonb_array_elements_text(coalesce(p->'who', '[]')));
  v_contact text[] := array(select jsonb_array_elements_text(coalesce(p->'contact', '[]')));
  v_src text[] := array(select jsonb_array_elements_text(coalesce(p->'src', '[]')));
  v_mail text[] := array(select jsonb_array_elements_text(coalesce(p->'send_mail', '[]')));
  v_tags text[] := array(select jsonb_array_elements_text(coalesce(p->'tags', '[]')));
  v_tagall boolean := coalesce((p->>'tag_all')::boolean, false);
  v_fields jsonb := coalesce(p->'fields', '[]');
  v_seen timestamptz := (p->>'seen_after')::timestamptz;
  v_first timestamptz := (p->>'first_after')::timestamptz;
  v_new timestamptz := (p->>'new_after')::timestamptz;
  v_drafts boolean := coalesce((p->>'drafts')::boolean, false);
  -- 동의 조건
  v_item uuid := (p->'consent'->>'item')::uuid;
  v_channels text[] := array(select jsonb_array_elements_text(coalesce(p->'consent'->'channels', '[]')));
  v_cstat text[] := array(select jsonb_array_elements_text(coalesce(p->'consent'->'statuses', '[]')));
  v_csite text := p->'consent'->>'site';
  v_cver text := p->'consent'->>'version';
  -- 2년 재확인이나 처리 결과 통지를 직접 챙겨야 하는 고객. TS 가 consent-due.ts 로 골라 넘긴다
  v_flagged jsonb := coalesce((select jsonb_object_agg(x, 1) from jsonb_array_elements_text(coalesce(p->'consent_flagged', '[]')) x), '{}');
  v_channel text;
  v_latest uuid;
  -- 정렬과 쪽
  v_sort text := coalesce(p->>'sort', 'seen');
  v_ko boolean := coalesce(p->>'locale', 'ko') = 'ko';
  v_unnamed text := coalesce(p->>'unnamed', '');
  v_offset int := greatest(0, coalesce((p->>'offset')::int, 0));
  v_limit int := greatest(0, coalesce((p->>'limit')::int, 300));
  v_out jsonb;
begin
  if v_item is not null then
    select case template_key when 'marketing_email' then 'mail' when 'marketing_sms' then 'sms' when 'night_ad' then 'sms' end
      into v_channel from consent_items where workspace_id = p_ws and id = v_item;
    select id into v_latest from consent_texts where workspace_id = p_ws and item_id = v_item and published_at is not null
      order by effective_on desc, seq desc limit 1;
  end if;

  with pool as materialized (
    select c.id, c.name, c.external_id, c.draft, c.locked_at is not null as locked, c.last_seen_at, c.created_at, c.send_mail_off_at is not null as mail_off,
      case when c.source <> 'channeltalk' and c.import_id is not null then 'import' else c.source end as source
    from contacts c
    where c.workspace_id = p_ws and c.merged_into is null and c.deleted_at is null
      and (v_imp is null or c.id in (select ic.contact_id from import_contacts ic where ic.import_id = v_imp))
      and (v_cscope is null or c.id in (select s.contact_id from contact_sites s where s.workspace_id = p_ws and s.widget_id = any(v_cscope)))
  ), conv as materialized (
    select v.id, v.contact_id, v.status, v.assignee_account_id, v.last_message_at, v.last_message_sender, v.created_at
    from conversations v
    where v.workspace_id = p_ws and v_conv
      and (v_call or v.widget_id = any(v_csites) or (v_cnull and v.widget_id is null)
        or (v.assignee_account_id = v_me and (v.widget_id = any(v_msites) or (v_mnull and v.widget_id is null))))
  ), ca as (
    select contact_id, count(*) as total, count(*) filter (where status = 'open') as open, count(*) filter (where status = 'snoozed') as snoozed,
      count(*) filter (where status = 'closed') as closed, max(last_message_at) as last_at,
      min(last_message_at) filter (where status = 'open' and last_message_sender = 'contact') as waiting,
      min(least(created_at, last_message_at)) as first_at,
      array_agg(distinct assignee_account_id::text) filter (where assignee_account_id is not null) as who
    from conv group by contact_id
  ), ident as materialized (
    -- 잠긴 고객의 연락처는 읽지 않는다
    select i.contact_id, i.kind, i.value, i.verified_at, i.bounced_at
    from contact_identities i join pool c on c.id = i.contact_id and not c.locked
    where i.workspace_id = p_ws
  ), ia as (
    select contact_id, bool_or(kind = 'email') as has_email, bool_or(kind <> 'email') as has_phone, bool_or(verified_at is not null) as verified,
      bool_or(kind = 'email' and bounced_at is not null) as bad, bool_or(kind = 'email' and bounced_at is null) as good,
      bool_or(v_pii and v_q is not null and (strpos(lower(value), v_q) > 0
        or (kind = 'phone' and v_phone is not null and strpos(regexp_replace(value, '[^0-9]', '', 'g'), v_phone) > 0))) as hit
    from ident group by contact_id
  ), dup as (
    select distinct i.contact_id from ident i
    join (select kind, lower(value) as value from ident group by 1, 2 having count(distinct contact_id) > 1) d on d.kind = i.kind and d.value = lower(i.value)
  ), sa as (
    select contact_id, array_agg(widget_id::text order by widget_id) as sites from contact_sites where workspace_id = p_ws group by contact_id
  ), ta as (
    select l.contact_id, array_agg(l.tag_id::text) as tags
    from contact_tag_links l join contact_tags t on t.id = l.tag_id and t.workspace_id = p_ws
    where l.workspace_id = p_ws group by l.contact_id
  ), bymsg as (
    select distinct v.contact_id from conv v
    where v_like is not null and v.id in (select m.conversation_id from messages m where m.workspace_id = p_ws and m.body ilike v_like limit 500)
  ), base as (
    select c.id, c.draft, c.locked, c.name, c.created_at,
      case when c.locked then '' else c.source end as source,
      case when c.locked then null else c.last_seen_at end as last_seen_at,
      coalesce(ca.total, 0) as total,
      case when c.locked then 0 else coalesce(ca.open, 0) end as open,
      case when c.locked then 0 else coalesce(ca.snoozed, 0) end as snoozed,
      case when c.locked then 0 else coalesce(ca.closed, 0) end as closed,
      case when c.locked then null else ca.last_at end as last_at,
      case when c.locked then null else ca.waiting end as waiting,
      least(c.created_at, ca.first_at) as first_seen,
      case when c.locked then '{}'::text[] else coalesce(ca.who, '{}') end as who,
      coalesce(sa.sites, '{}') as sites,
      case when c.locked then '{}'::text[] else coalesce(ta.tags, '{}') end as tags,
      coalesce(ia.has_email, false) as has_email, coalesce(ia.has_phone, false) as has_phone, coalesce(ia.verified, false) as verified,
      dup.contact_id is not null as dup,
      case when not v_send or c.locked then 'on' when c.mail_off then 'off' when ia.bad and not ia.good then 'bounced' else 'on' end as mail,
      case when k.contact_id is null then 'none' when k.status = 'withdrawn' then 'withdrawn'
        when v_latest is not null and k.text_id is distinct from v_latest then 'reconfirm' else 'granted' end as cstate,
      (cardinality(v_channels) = 0 or coalesce(v_channel = any(v_channels), false))
        and (v_csite is null or v_csite = any(coalesce(sa.sites, '{}')))
        and (v_cver is null or exists (select 1 from consent_texts x where x.id = k.text_id and x.workspace_id = p_ws and x.item_id = v_item and x.published_at is not null and x.version = v_cver)) as cbase
    from pool c
    left join ca on ca.contact_id = c.id
    left join ia on ia.contact_id = c.id
    left join dup on dup.contact_id = c.id
    left join sa on sa.contact_id = c.id
    left join ta on ta.contact_id = c.id
    left join consents k on v_item is not null and k.workspace_id = p_ws and k.item_id = v_item and k.contact_id = c.id
    where v_q is null or (not c.locked and (
      strpos(lower(coalesce(c.name, '')), v_q) > 0
      or (v_pii and strpos(lower(coalesce(c.external_id, '')), v_q) > 0)
      or coalesce(ia.hit, false)
      or c.id in (select contact_id from bymsg)))
  ), flag as (
    -- 잠긴 고객은 숨긴 값이 필요한 조건이 걸리면 빠진다. 사이트, 처음 방문, 빠른 보기만 통과한다
    select b.*,
      coalesce(case v_view when 'open' then open > 0 when 'waiting' then waiting is not null when 'new' then first_seen > v_new
        when 'verified' then verified when 'dup' then dup else true end, false) as ok_view,
      cardinality(v_sites) = 0 or sites && v_sites as ok_sites,
      cardinality(v_status) = 0 or (not locked and (
        ('open' = any(v_status) and open > 0) or ('waiting' = any(v_status) and waiting is not null) or ('snoozed' = any(v_status) and snoozed > 0)
        or ('closed' = any(v_status) and total > 0 and open + snoozed = 0) or ('none' = any(v_status) and total = 0))) as ok_status,
      cardinality(v_who) = 0 or who && v_who as ok_who,
      v_seen is null or coalesce(last_seen_at > v_seen, false) as ok_seen,
      cardinality(v_contact) = 0 or (not locked and (has_email or not 'email' = any(v_contact))
        and (has_phone or not 'phone' = any(v_contact)) and (verified or not 'verified' = any(v_contact))) as ok_contact,
      cardinality(v_tags) = 0 or case when v_tagall then tags @> v_tags else tags && v_tags end as ok_tags,
      jsonb_array_length(v_fields) = 0 or (not locked and not exists (
        select 1 from jsonb_array_elements(v_fields) d where not exists (
          select 1 from contact_field_values fv where fv.contact_id = b.id and fv.field_id = (d->>'id')::uuid and fv.workspace_id = p_ws
            and public.contact_field_match(d, fv.value)))) as ok_fields,
      cardinality(v_src) = 0 or (not locked and case when source in ('channeltalk', 'import') then source else 'widget' end = any(v_src)) as ok_src,
      v_first is null or first_seen > v_first as ok_first,
      cardinality(v_mail) = 0 or (not locked and mail = any(v_mail)) as ok_mail,
      v_item is null or (not locked and cbase and (cardinality(v_cstat) = 0 or cstate = any(v_cstat) or ('reconfirm' = any(v_cstat) and v_flagged ? id::text))) as ok_consent
    from base b
  ), r as materialized (
    select f.*, (not ok_view)::int + (not ok_sites)::int + (not ok_status)::int + (not ok_who)::int + (not ok_seen)::int + (not ok_contact)::int
      + (not ok_tags)::int + (not ok_fields)::int + (not ok_src)::int + (not ok_first)::int + (not ok_mail)::int + (not ok_consent)::int as nfail
    from flag f
  ), shown as (
    select * from r where v_drafts or not draft
  ), hit as (
    select * from shown where nfail = 0
  ), keyed as (
    select h.*,
      date_trunc('milliseconds', case v_sort
        when 'conv' then case when locked then created_at else coalesce(last_at, 'epoch') end
        when 'first' then first_seen
        when 'name' then null
        else coalesce(case when locked then created_at else last_seen_at end, 'epoch') end) as k_at,
      case when v_sort = 'name' then
        case when locked then (case when draft then v_unnamed else '' end)
          else coalesce(nullif(name, ''),
            (select public.contact_display(i.kind, i.value, v_pii) from contact_identities i where i.workspace_id = p_ws and i.contact_id = h.id order by (i.kind <> 'email'), i.id limit 1),
            v_unnamed) end
      end as k_name
    from hit h
  ), page as (
    select * from (
      select k.*, row_number() over (order by k_at desc nulls last,
        (case when v_ko then k_name end) collate "ko-x-icu", (case when not v_ko then k_name end) collate "en-x-icu", draft, id) as n
      from keyed k
    ) x where n > v_offset and n <= v_offset + v_limit
  ), active as (
    -- 묶음별 건수: 그 묶음을 뺀 나머지 조건으로 센다. 잠긴 고객은 사이트 묶음에만 센다
    select * from shown where not locked and nfail <= 1
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'total', total, 'open', open, 'snoozed', snoozed, 'closed', closed,
      'lastConvAt', last_at, 'waitingSince', waiting, 'firstSeen', first_seen, 'sites', sites, 'assignees', who) order by n) from page), '[]'),
    'matched', (select count(*) from hit),
    'total', (select count(*) from r where not draft),
    'draftCount', (select count(*) from r where draft),
    'viewCounts', (select jsonb_build_object('all', count(*), 'open', count(*) filter (where open > 0), 'waiting', count(*) filter (where waiting is not null),
      'new', count(*) filter (where first_seen > v_new), 'verified', count(*) filter (where verified), 'dup', count(*) filter (where dup)) from r where not draft),
    'facets', jsonb_build_object(
      'sites', coalesce((select jsonb_object_agg(s, n) from (select s, count(*) as n from shown, unnest(sites) s where nfail = 0 or (nfail = 1 and not ok_sites) group by s) x), '{}'),
      'tags', coalesce((select jsonb_object_agg(t, n) from (select t, count(*) as n from active, unnest(tags) t where nfail = 0 or not ok_tags group by t) x), '{}'),
      'who', coalesce((select jsonb_object_agg(w, n) from (select w, count(*) as n from active, unnest(who) w where nfail = 0 or not ok_who group by w) x), '{}'),
      'status', (select jsonb_build_object('open', count(*) filter (where open > 0), 'waiting', count(*) filter (where waiting is not null),
        'snoozed', count(*) filter (where snoozed > 0), 'closed', count(*) filter (where total > 0 and open + snoozed = 0), 'none', count(*) filter (where total = 0))
        from active where nfail = 0 or not ok_status),
      'contact', (select jsonb_build_object('email', count(*) filter (where has_email), 'phone', count(*) filter (where has_phone), 'verified', count(*) filter (where verified))
        from active where nfail = 0 or not ok_contact),
      'sendMail', (select jsonb_build_object('on', count(*) filter (where mail = 'on'), 'off', count(*) filter (where mail = 'off'), 'bounced', count(*) filter (where mail = 'bounced'))
        from active where nfail = 0 or not ok_mail),
      'seen', (select jsonb_build_object('today', count(*) filter (where last_seen_at > now() - interval '24 hours'),
        '7d', count(*) filter (where last_seen_at > now() - interval '168 hours'), '30d', count(*) filter (where last_seen_at > now() - interval '720 hours'))
        from active where nfail = 0 or not ok_seen),
      'src', (select jsonb_build_object('widget', count(*) filter (where source not in ('channeltalk', 'import')), 'channeltalk', count(*) filter (where source = 'channeltalk'),
        'import', count(*) filter (where source = 'import')) from active where nfail = 0 or not ok_src)),
    'consentCounts', case when v_item is null then '{}'::jsonb else (select jsonb_build_object(
      'granted', count(*) filter (where cstate = 'granted'), 'none', count(*) filter (where cstate = 'none'),
      'withdrawn', count(*) filter (where cstate = 'withdrawn'), 'reconfirm', count(*) filter (where cstate = 'reconfirm' or v_flagged ? id::text))
      from active where (nfail = 0 or not ok_consent) and cbase) end,
    -- 동의 항목 옆 건수: 워크스페이스의 동의함 기록 수(조건과 권한 범위를 걸지 않는다)
    'consentGranted', case when v_send then coalesce((select jsonb_object_agg(item_id, n) from (select item_id, count(*) as n from consents where workspace_id = p_ws and status = 'granted' group by item_id) x), '{}') else '{}'::jsonb end
  ) into v_out;
  return v_out;
end $$;
revoke all on function public.contacts_page(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.contacts_page(uuid, jsonb) to service_role;
