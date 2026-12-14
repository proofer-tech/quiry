-- 안내 메일 시스템 템플릿 두 종의 제목과 문단을 시안 ConsentNoticeMails 의 순서와 문구에 맞춘다(합쇼체, D29).
-- 보내는 쪽 표와 사이트 이름 머리말, 날짜는 발송이 채운다. 프로덕션 적용은 사용자 승인 뒤에 한다.
update public.send_templates set
  subject = '광고 수신 동의 처리 결과',
  blocks = '[{"type":"p","runs":[{"text":"{이름|고객} 님, 요청하신 광고성 정보 수신 동의를 처리했습니다."}]},{"type":"p","runs":[{"text":"원하지 않으시면 아래 링크로 언제든지 철회할 수 있습니다."}]}]'::jsonb,
  updated_at = now()
where system and system_key = 'consent_result';
update public.send_templates set
  subject = '광고성 정보 수신 동의 여부 확인 안내',
  blocks = '[{"type":"p","runs":[{"text":"{이름|고객} 님께서 동의하신 광고 메일 수신에 대해, 관련 법령에 따라 2년마다 수신 동의 여부를 확인합니다."}]},{"type":"p","runs":[{"text":"계속 받으시려면 별도로 조치하지 않으셔도 됩니다. 수신을 원하지 않으시면 아래 버튼을 눌러 주십시오."}]}]'::jsonb,
  updated_at = now()
where system and system_key = 'consent_reconfirm';
