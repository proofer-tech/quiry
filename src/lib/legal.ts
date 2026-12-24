// 법무 설정값과 약관 문서 한 곳. 서버와 브라우저가 함께 쓸 수 있도록 server-only 를 붙이지 않는다.
// 약관 문서와 설정값. 본문(src/legal/*.ko.md)의 {{키:제안값}} 자리는 아래 LEGAL 값으로 채운다.
// 값이 비어 있으면 화면에 노란 "미정" 칩(제안값이 있으면 그 글자)으로 보인다.
// 약관 시행 상태와 판은 consent_texts 가 정한다(legal-data-public.ts).

// 보관 기간(일). 파기 크론(privacy.ts)과 처리 기록(processing-log.ts)이 읽고, 처리방침 숫자도 같은 값에서 나온다
export const RETENTION = {
  workspaceGraceDays: 30, // 삭제 예약 뒤 내보내기만 되는 기간(이용약관 제19조)
  accountGraceDays: 30, // 탈퇴 예약 뒤 계정과 개인정보를 지우기까지
  inviteExpiredDays: 14, // 만료된 초대를 지우기까지
  pushDisabledDays: 30, // 꺼진 웹 푸시 구독을 지우기까지
  notificationDays: 90, // notifications, deliveries 보관
  processingLogDays: 730, // 개인정보 처리 기록(열람, 수정, 내보내기, 삭제): 2년
  permissionLogDays: 1095, // 권한 부여와 변경 기록: 3년
  accessLogMonths: 3, // 접속 기록(access_logs): 통신비밀보호법 시행령 최소 3개월
  chatYears: 3, // 문의 대화와 폼 응답: 마지막 연락 뒤 파기까지(처리방침 2번 4호 chatRetention)
};

export const LEGAL = {
  /** 개인정보 보호책임자 표시(이름, 직책) */
  officer: "임한솔, 대표이사",
  email: "hsol@proofer.tech",
  phone: "010-5182-0520",
  /** 문자 발송 사업자 이름 */
  smsVendor: "",
  /** 아래는 단위까지 쓴다. 예: "30일", "3개월", "3년". 구현된 기간은 RETENTION 에서 가져온다 */
  inviteDays: `${RETENTION.inviteExpiredDays}일`,
  pushDays: `${RETENTION.pushDisabledDays}일`,
  chatRetention: `${RETENTION.chatYears}년`,
  notifyLogRetention: `${RETENTION.notificationDays}일`,
  accessLogRetention: "",
  vercelLogRetention: "",
  sesRetention: "",
  backupDays: "",
} as const;

export type LegalKey = keyof typeof LEGAL;

export type LegalDoc = "terms" | "dpa" | "privacy";
export const DOCS: { key: LegalDoc; path: string; titleKey: string; descKey: string }[] = [
  { key: "terms", path: "/terms", titleKey: "legal.doc.terms", descKey: "legal.doc.termsDesc" },
  { key: "dpa", path: "/terms/dpa", titleKey: "legal.doc.dpa", descKey: "legal.doc.dpaDesc" },
  { key: "privacy", path: "/privacy", titleKey: "legal.doc.privacy", descKey: "legal.doc.privacyDesc" },
];
/** 고객사 처리방침 주소를 비웠을 때 위젯이 가리키는 곳 */
export const CUSTOMER_POLICY_PATH = "/privacy#customer";

/** 날짜 문자열("YYYY-MM-DD" 또는 ISO)을 언어에 맞는 긴 날짜로 */
export function fmtLegalDate(ymd: string, locale: string) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? new Date(`${ymd}T12:00:00+09:00`) : new Date(ymd);
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ko-KR", { dateStyle: "long", timeZone: "Asia/Seoul" }).format(d);
}

/** quiry 자신의 약관 셋 항목 id(워크스페이스 proofer 의 사이트 quiry, dira 884fda23 이관). 아직 다른 코드는 읽지 않는다 */
export const QUIRY_LEGAL_SITE = "d268354f-5fb2-4f28-afcd-6f163fbc2d57"; // 사이트 quiry(widgets.id). 가입 동의는 이 사이트 항목에 남긴다
export const QUIRY_LEGAL_ITEMS = {
  terms: "d08bb04a-be7c-4c06-8c8c-0cc02d6ef4d5",
  dpa: "a9879f9f-21c2-44ff-8880-8ba3e2c09f51",
  privacy: "023fccb2-88c1-4e7c-b73d-0e8879ea53fe",
} as const;
