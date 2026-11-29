// 법무 설정값과 약관 문서 한 곳. 서버와 브라우저가 함께 쓸 수 있도록 server-only 를 붙이지 않는다.
// 약관 문서와 설정값. 본문(src/legal/*.ko.md)의 {{키:제안값}} 자리는 아래 LEGAL 값으로 채운다.
// 값이 비어 있으면 화면에 노란 "미정" 칩(제안값이 있으면 그 글자)으로 보인다.
// 시행일(effectiveDate)을 채우면 초안 상태가 풀려서 로그인 고지, 동의 안내, 설정 메뉴, 위젯 고지, 랜딩 바닥 링크가 한 번에 켜진다.
// 켜기 전에 supabase/migrations/20261129050000_legal.sql 을 운영 DB 에 적용해야 한다.

export const LEGAL = {
  // 개인정보 처리 기록(열람, 수정, 내보내기, 삭제): 2년. 파기 크론(권리 기능 티켓 f893cc9a)이 읽는다
  processingLogRetentionDays: 730,
  // 권한 부여와 변경 기록: 3년
  permissionLogRetentionDays: 1095,
  /** 시행일 "YYYY-MM-DD". 비어 있으면 초안 */
  effectiveDate: "",
  /** 개인정보 보호책임자 표시(이름, 직책) */
  officer: "",
  email: "",
  phone: "",
  /** 문자 발송 사업자 이름 */
  smsVendor: "",
  /** Vercel 함수 실행 지역 */
  vercelRegion: "",
  /** 아래는 단위까지 쓴다. 예: "30일", "3개월", "3년" */
  inviteDays: "",
  pushDays: "",
  chatRetention: "",
  notifyLogRetention: "",
  accessLogRetention: "",
  vercelLogRetention: "",
  resendRetention: "",
  backupDays: "",
  /** 요금제와 환불: 유료 정책이 정해지면 채운다 */
  refund: "",
} as const;

export type LegalKey = keyof typeof LEGAL;

/** 지금 공개할 판. 문서를 고쳐 새로 시행할 때 판을 더한다(이전 판 보기는 판 하나일 때 비활성) */
export const EDITION = "2026-11-29";
export const EDITIONS = [EDITION];

export type LegalDoc = "terms" | "dpa" | "privacy";
export const DOCS: { key: LegalDoc; path: string; titleKey: string; descKey: string }[] = [
  { key: "terms", path: "/terms", titleKey: "legal.doc.terms", descKey: "legal.doc.termsDesc" },
  { key: "dpa", path: "/terms/dpa", titleKey: "legal.doc.dpa", descKey: "legal.doc.dpaDesc" },
  { key: "privacy", path: "/privacy", titleKey: "legal.doc.privacy", descKey: "legal.doc.privacyDesc" },
];
/** 동의를 기록하는 문서(처리방침은 안내만 한다) */
export const CONSENT_DOCS: LegalDoc[] = ["terms", "dpa"];

export const legalDraft = () => !LEGAL.effectiveDate;

/** 고객사 처리방침 주소를 비웠을 때 위젯이 가리키는 곳 */
export const CUSTOMER_POLICY_PATH = "/privacy#customer";

/** 날짜 문자열("YYYY-MM-DD" 또는 ISO)을 언어에 맞는 긴 날짜로 */
export function fmtLegalDate(ymd: string, locale: string) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? new Date(`${ymd}T12:00:00+09:00`) : new Date(ymd);
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ko-KR", { dateStyle: "long", timeZone: "Asia/Seoul" }).format(d);
}
