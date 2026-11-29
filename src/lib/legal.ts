// 법무 설정값. 보관 기간을 바꾸면 처리 기록 파기 작업(권리 기능 티켓 f893cc9a 의 파기 크론)이 이 값을 읽는다.
// 서버와 브라우저가 함께 쓸 수 있도록 server-only 를 붙이지 않는다.
export const LEGAL = {
  // 개인정보 처리 기록(열람, 수정, 내보내기, 삭제): 2년
  processingLogRetentionDays: 730,
  // 권한 부여와 변경 기록: 3년
  permissionLogRetentionDays: 1095,
} as const;
