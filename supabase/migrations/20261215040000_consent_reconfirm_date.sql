-- 재확인 안내 본문 첫 문단을 시안 ConsentNoticeMails 대로 사이트 이름과 처음 동의한 날을 넣는 문장으로 바꾼다({사이트}, {동의일}은 발송이 채운다).
-- 프로덕션 적용은 사용자 승인 뒤에 한다.
update public.send_templates set
  blocks = jsonb_set(blocks, '{0,runs,0,text}', to_jsonb('{이름|고객} 님은 {동의일} 에 {사이트} 의 광고 메일 수신에 동의하셨습니다. 관련 법령에 따라 2년마다 수신 동의 여부를 확인합니다.'::text)),
  updated_at = now()
where system and system_key = 'consent_reconfirm';
