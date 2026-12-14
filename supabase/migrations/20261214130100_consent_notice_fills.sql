-- 재확인 안내 첫 문단에 사이트 이름과 처음 동의한 날을 넣는 자리({사이트}, {동의일})를 둔다. 발송이 채운다(src/lib/consent-notice.ts).
-- 프로덕션 적용은 사용자 승인 뒤에 한다.
update public.send_templates set
  blocks = '[{"type":"p","runs":[{"text":"{이름|고객} 님은 {동의일} 에 {사이트} 의 광고 메일 수신에 동의하셨습니다. 관련 법령에 따라 2년마다 수신 동의 여부를 확인합니다."}]},{"type":"p","runs":[{"text":"계속 받으시려면 별도로 조치하지 않으셔도 됩니다. 수신을 원하지 않으시면 아래 버튼을 눌러 주십시오."}]}]'::jsonb,
  updated_at = now()
where system and system_key = 'consent_reconfirm';
