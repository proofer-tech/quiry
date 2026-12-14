-- 안내 메일 시스템 템플릿 두 종(처리 결과 통지, 재확인 안내)을 합쇼체로 바꾼다(D29: 고객사 이름으로 나가는 글).
-- 시스템 행은 workspace_id 가 없는 잠긴 행이라 마이그레이션으로만 바뀐다. 프로덕션 적용은 사용자 승인 뒤에 한다.
update public.send_templates set
  subject = '{고객 이름} 님의 요청을 처리했습니다',
  blocks = '[{"type":"p","runs":[{"text":"요청하신 내용을 처리했습니다. 처리 결과는 아래와 같습니다."}]}]'::jsonb,
  updated_at = now()
where system and system_key = 'consent_result';
update public.send_templates set
  subject = '수신 동의 여부 확인 안내',
  blocks = '[{"type":"p","runs":[{"text":"관련 법령에 따라 2년마다 광고성 정보 수신 동의 여부를 확인합니다. 계속 받으시려면 별도로 조치하지 않으셔도 됩니다. 수신을 원하지 않으시면 아래 버튼을 눌러 주십시오."}]}]'::jsonb,
  updated_at = now()
where system and system_key = 'consent_reconfirm';
