-- 실제 스키마에서: 고지 기본 시각, 수신 거부 링크의 문자, 야간 동의 철회, 통지 기록, 발송 정지 확인. 끝에 rollback 한다.
begin;
\i supabase/migrations/20270102100000_consent_legal_notices.sql
do $$
declare w uuid; a uuid := gen_random_uuid(); site uuid; c uuid; r jsonb; today date := (now() at time zone 'Asia/Seoul')::date; bad boolean;
  em uuid; sms uuid; night uuid; terms uuid; t1 uuid; t2 uuid; s uuid; watch jsonb; kind text;
begin
  select id into w from workspaces order by created_at limit 1;
  insert into widgets (workspace_id, name, key) values (w, '법정 안내 시험', 'legal-' || substr(gen_random_uuid()::text, 1, 12)) returning id into site;
  insert into contacts (workspace_id, name, draft) values (w, '시험 고객', false) returning id into c;
  insert into contact_identities (workspace_id, contact_id, kind, value) values (w, c, 'email', 'legal-' || c || '@example.com');
  perform cmd_consent(w, a, 'item_seed', jsonb_build_object('site_id', site));
  select id into em from consent_items where widget_id = site and template_key = 'marketing_email';
  select id into sms from consent_items where widget_id = site and template_key = 'marketing_sms';
  select id into night from consent_items where widget_id = site and template_key = 'night_ad';
  terms := (cmd_consent(w, a, 'item_create', jsonb_build_object('site_id', site, 'name', '이용약관'))->>'id')::uuid;

  -- 고지 기본 시각: 8일 전, 불리하면 31일 전 오전 10시. 최소 기한 7일, 30일은 그대로
  t1 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', terms, 'effective_on', today + 40, 'body', '가'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t1, 'deploy_note', 'x', 'notify', 'consenters'));
  assert (select notify_at = ((today + 32)::timestamp + interval '10 hours') at time zone 'Asia/Seoul' from consent_texts where id = t1), 'L1 8일 전 10시';
  t1 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', terms, 'effective_on', today + 40, 'body', '나'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t1, 'deploy_note', 'x', 'notify', 'consenters', 'unfavorable', true));
  assert (select notify_at = ((today + 9)::timestamp + interval '10 hours') at time zone 'Asia/Seoul' from consent_texts where id = t1), 'L2 불리하면 31일 전 10시';
  t2 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', terms, 'effective_on', today + 7, 'body', '다'))->>'id')::uuid;
  perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t2, 'deploy_note', 'x'));
  perform cmd_consent(w, a, 'text_notify', jsonb_build_object('text_id', t2));
  assert (select notify_at = now() from consent_texts where id = t2), 'L3 당긴 시각이 지났으면 바로(7일 전까지 고를 수 있다)';
  t2 := (cmd_consent(w, a, 'text_create', jsonb_build_object('item_id', terms, 'effective_on', today + 6, 'body', '라'))->>'id')::uuid;
  bad := false; begin perform cmd_consent(w, a, 'text_publish', jsonb_build_object('text_id', t2, 'deploy_note', 'x', 'notify', 'consenters')); exception when others then bad := sqlerrm like '%notify_too_close%'; end;
  assert bad, 'L4 7일보다 가까우면 거절';

  -- 수신 거부 링크: 처리 결과, 재확인 메일에서는 그 메일에 실린 문자, 야간 동의도 철회한다
  perform cmd_consent(w, a, 'grant', jsonb_build_object('contact_id', c, 'item_id', i, 'source', 'form')) from unnest(array[em, sms, night]) i;
  foreach kind in array array['reconfirm', 'result'] loop
    r := cmd_send_group_add(w, '{"type":"system"}', kind, 'legal-' || kind, '안내', jsonb_build_array(jsonb_build_object('id', rpad('LEGAL' || kind, 20, '0'), 'contact_id', c, 'email', 'legal@example.com')));
    s := (r->>'send_id')::uuid;
    update sends set widget_id = site where id = s;
    assert cmd_consent_notice_many(w, jsonb_build_array(
      jsonb_build_object('contact_id', c, 'item_id', sms, 'kind', kind, 'cycle_key', 'k1', 'email', 'legal@example.com', 'recipient_id', rpad('LEGAL' || kind, 20, '0')),
      jsonb_build_object('contact_id', c, 'item_id', night, 'kind', kind, 'cycle_key', 'k1', 'email', 'legal@example.com', 'recipient_id', rpad('LEGAL' || kind, 20, '0')))) = 2, 'L5 한 번에 기록';
    assert cmd_consent_notice_many(w, jsonb_build_array(jsonb_build_object('contact_id', c, 'item_id', sms, 'kind', kind, 'cycle_key', 'k1', 'email', 'legal@example.com'))) = 0, 'L6 같은 안내는 두 번 기록하지 않는다';
    perform cmd_send_unsub(rpad('LEGAL' || kind, 20, '0'), true);
    assert (select count(*) = 3 from consents where contact_id = c and item_id in (em, sms, night) and status = 'withdrawn'), 'L7 수신 거부가 세 항목 철회 ' || kind;
    assert (select send_mail_off_at is not null from contacts where id = c), 'L8 메일 끔도 저장';
    perform cmd_send_unsub(rpad('LEGAL' || kind, 20, '0'), false);
    assert (select count(*) = 3 from consents where contact_id = c and item_id in (em, sms, night) and status = 'granted'), 'L9 되돌리면 다시 동의 ' || kind;
  end loop;

  -- 발송 정지: worker 주소가 죽어 큐와 예약 약관 메일이 그대로 남은 상태
  delete from pgmq.q_jobs; delete from pgmq.q_events;
  update sends set scheduled_at = now() + interval '1 day' where group_kind is not null and id <> s;
  update consent_texts set notify_at = now() + interval '1 day' where false;
  insert into pgmq.q_jobs (vt, message) values (now() - interval '20 days', '{"kind":"send.dispatch"}'), (now() + interval '1 hour', '{}'), (now() - interval '1 minute', '{}');
  update sends set scheduled_at = now() - interval '7 hours', status = 'scheduled' where id = s;
  update send_recipients set status = 'queued' where send_id = s;
  watch := send_watch(30);
  assert jsonb_array_length(watch->'queues') = 1 and watch->'queues'->0->>'queue' = 'jobs' and (watch->'queues'->0->>'count')::int = 1, 'L10 30분 넘게 안 읽힌 메시지만';
  assert exists (select 1 from jsonb_array_elements(watch->'mails') m where m->>'id' = s::text and (m->>'waiting')::int = 1), 'L11 예약 시각을 넘긴 약관 메일';
  update sends set scheduled_at = now() - interval '10 minutes' where id = s;
  assert not exists (select 1 from jsonb_array_elements(send_watch(30)->'mails') m where m->>'id' = s::text), 'L12 30분 안은 아직';
  -- 고객 목록 '재확인 필요': TS 가 넘긴 직접 챙길 고객도 거른 결과와 건수에 든다
  watch := jsonb_build_object('consent', jsonb_build_object('item', em, 'channels', '[]'::jsonb, 'statuses', jsonb_build_array('reconfirm')), 'q', '시험 고객', 'limit', 1000);
  assert not contacts_page(w, watch)->'rows' @> jsonb_build_array(jsonb_build_object('id', c)), 'L13 동의한 고객은 재확인 필요가 아니다';
  r := contacts_page(w, watch || jsonb_build_object('consent_flagged', jsonb_build_array(c)));
  assert r->'rows' @> jsonb_build_array(jsonb_build_object('id', c)) and (r->'consentCounts'->>'reconfirm')::int >= 1, 'L14 직접 챙길 고객은 재확인 필요에 나온다';
  raise notice 'consent legal notices: OK';
end $$;
rollback;
