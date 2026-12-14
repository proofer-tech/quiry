-- 고객의 발송 받기 값(contacts.send_mail_off_at, send_sms_off_at)을 마케팅 동의 이력으로 옮긴다. 쓰기는 cmd_consent 를 거친다.
-- 끈 고객은 이메일 광고성 정보(marketing_email), 문자 광고성 정보(marketing_sms) 항목의 철회(withdrawn)로 남기고, 철회 시각은 끈 시각, 경로는 send_*_off_via 다.
-- 여러 번 돌려도 안전하다: 그 항목에 이미 consents 행이 있는 고객은 건너뛴다. 옛 컬럼과 send_pref 를 읽는 코드는 그대로 둔다.
-- 선행: 20261214060000_consent_cmd.sql. 프로덕션 적용은 사용자 승인 뒤에 한다.
do $$
declare r record;
begin
  for r in
    select c.workspace_id, c.id as contact_id, i.id as item_id, ch.channel, ch.off_at, ch.via
    from contacts c
    cross join lateral (values ('mail', c.send_mail_off_at, c.send_mail_off_via), ('sms', c.send_sms_off_at, c.send_sms_off_via)) as ch(channel, off_at, via)
    join consent_items i on i.workspace_id = c.workspace_id and i.template_key = case ch.channel when 'mail' then 'marketing_email' else 'marketing_sms' end
    where ch.off_at is not null
      and not exists (select 1 from consents k where k.workspace_id = c.workspace_id and k.contact_id = c.id and k.item_id = i.id)
  loop
    perform cmd_consent(r.workspace_id, null, 'withdraw', jsonb_build_object(
      'contact_id', r.contact_id, 'item_id', r.item_id, 'source', 'migrated_send_pref', 'occurred_at', r.off_at,
      'meta', jsonb_build_object('migrated_from', 'send_pref', 'channel', r.channel, 'via', r.via)));
  end loop;
end $$;

-- 비교(채널별 건수가 같아야 한다): send_pref 로 끈 고객 수와 마케팅 철회 상태 수
select 'mail' as channel,
  (select count(*) from contacts where send_mail_off_at is not null) as send_pref,
  (select count(*) from consents k join consent_items i on i.workspace_id = k.workspace_id and i.id = k.item_id where i.template_key = 'marketing_email' and k.status = 'withdrawn') as consents
union all select 'sms',
  (select count(*) from contacts where send_sms_off_at is not null),
  (select count(*) from consents k join consent_items i on i.workspace_id = k.workspace_id and i.id = k.item_id where i.template_key = 'marketing_sms' and k.status = 'withdrawn');
