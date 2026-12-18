// 법무 설정값과 약관 문서 한 곳. 서버와 브라우저가 함께 쓸 수 있도록 server-only 를 붙이지 않는다.
// 약관 문서와 설정값. 본문(src/legal/*.ko.md)의 {{키:제안값}} 자리는 아래 LEGAL 값으로 채운다.
// 값이 비어 있으면 화면에 노란 "미정" 칩(제안값이 있으면 그 글자)으로 보인다.
// 시행일은 문서마다 둘이다. privacyEffectiveDate 는 처리방침, termsEffectiveDate 는 이용약관과 처리위탁 약관. 채우면 그 문서의 초안 상태가 풀리고 딸린 링크와 고지가 켜진다.
// 켜기 전에 supabase/migrations/20261129050000_legal.sql 을 운영 DB 에 적용해야 한다.

// 보관 기간(일). 파기 크론(privacy.ts)과 처리 기록(processing-log.ts)이 읽고, 처리방침 숫자도 같은 값에서 나온다
export const RETENTION = {
  workspaceGraceDays: 30, // 삭제 예약 뒤 내보내기만 되는 기간(이용약관 제19조)
  accountGraceDays: 30, // 탈퇴 예약 뒤 계정과 개인정보를 지우기까지
  inviteExpiredDays: 14, // 만료된 초대를 지우기까지
  pushDisabledDays: 30, // 꺼진 웹 푸시 구독을 지우기까지
  notificationDays: 90, // notifications, deliveries 보관
  processingLogDays: 730, // 개인정보 처리 기록(열람, 수정, 내보내기, 삭제): 2년
  permissionLogDays: 1095, // 권한 부여와 변경 기록: 3년
  chatYears: 3, // 문의 대화와 폼 응답: 마지막 연락 뒤 파기까지(처리방침 2번 4호 chatRetention)
};

export const LEGAL = {
  /** 개인정보 처리방침 시행일 "YYYY-MM-DD". 비어 있으면 /privacy 는 초안이고 처리방침 링크와 고지, 설정 메뉴가 숨는다 */
  privacyEffectiveDate: "2026-11-30",
  /** 이용약관과 처리위탁 약관 시행일. 비어 있으면 /terms, /terms/dpa 는 초안이고 로그인 동의 한 줄, 동의 기록과 안내, 바닥 이용약관 링크가 숨는다 */
  termsEffectiveDate: "2026-12-01",
  /** 처리위탁 약관 시행일(이용약관 새 판과 따로 둔다) */
  dpaEffectiveDate: "2026-11-30",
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

/** 문서마다 지금 공개할 판. 문서를 고쳐 새로 시행할 때 그 문서의 판만 더한다(이전 판 보기는 판 하나일 때 비활성) */
export const EDITION = { terms: "2026-12-02", dpa: "2026-11-29", privacy: "2026-12-14" } as const;
/** 처리방침 판 목록(새 판이 앞). file 은 src/legal 아래 본문, effective 는 그 판의 시행일. 방침 10절: 새 판은 시행 7일 전에 올리고 이전 판도 둔다 */
export const PRIVACY_EDITIONS = [
  // 2026-12-14 판: 메일 수탁자를 Resend 에서 Amazon SES(서울 리전)로 바꾸고 국외 이전 표에서 메일 줄을 뺌
  { date: "2026-12-14", effective: "2026-12-14", file: "privacy.ko.md" },
  { date: "2026-12-02", effective: "2026-12-09", file: "privacy.2026-12-02.ko.md" },
  { date: "2026-12-01", effective: "2026-12-08", file: "privacy.2026-12-01.ko.md" },
  { date: "2026-11-29", effective: "2026-11-30", file: "privacy.2026-11-29.ko.md" },
] as const;

/** 이용약관 판 목록(새 판이 앞). 처리방침과 같은 형식 */
export const TERMS_EDITIONS = [
  { date: "2026-12-02", effective: "2026-12-09", file: "terms.ko.md" },
  { date: "2026-12-01", effective: "2026-12-01", file: "terms.2026-12-01.ko.md" },
  { date: "2026-11-29", effective: "2026-11-30", file: "terms.2026-11-29.ko.md" },
] as const;
/** 이전 판 보기를 쓰는 문서의 판 목록 */
export const EDITIONS_OF = { terms: TERMS_EDITIONS, privacy: PRIVACY_EDITIONS } as const;

export type LegalDoc = "terms" | "dpa" | "privacy";
export const DOCS: { key: LegalDoc; path: string; titleKey: string; descKey: string }[] = [
  { key: "terms", path: "/terms", titleKey: "legal.doc.terms", descKey: "legal.doc.termsDesc" },
  { key: "dpa", path: "/terms/dpa", titleKey: "legal.doc.dpa", descKey: "legal.doc.dpaDesc" },
  { key: "privacy", path: "/privacy", titleKey: "legal.doc.privacy", descKey: "legal.doc.privacyDesc" },
];
/** 동의를 기록하는 문서(처리방침은 안내만 한다) */
export const CONSENT_DOCS: LegalDoc[] = ["terms", "dpa"];

export const privacyOn = () => !!LEGAL.privacyEffectiveDate;
export const termsOn = () => !!LEGAL.termsEffectiveDate;
/** 문서별 시행 여부와 시행일. 처리위탁 약관은 이용약관과 같이 시행한다 */
export const docOn = (doc: LegalDoc) => (doc === "privacy" ? privacyOn() : termsOn());
export const effectiveOf = (doc: LegalDoc) => (doc === "privacy" ? LEGAL.privacyEffectiveDate : doc === "dpa" ? LEGAL.dpaEffectiveDate : LEGAL.termsEffectiveDate);

/** 고객사 처리방침 주소를 비웠을 때 위젯이 가리키는 곳 */
export const CUSTOMER_POLICY_PATH = "/privacy#customer";

/** 날짜 문자열("YYYY-MM-DD" 또는 ISO)을 언어에 맞는 긴 날짜로 */
export function fmtLegalDate(ymd: string, locale: string) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? new Date(`${ymd}T12:00:00+09:00`) : new Date(ymd);
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ko-KR", { dateStyle: "long", timeZone: "Asia/Seoul" }).format(d);
}

/** quiry 자신의 약관 셋 항목 id(워크스페이스 proofer 의 사이트 quiry, dira 884fda23 이관). 아직 다른 코드는 읽지 않는다 */
export const QUIRY_LEGAL_ITEMS = {
  terms: "d08bb04a-be7c-4c06-8c8c-0cc02d6ef4d5",
  dpa: "a9879f9f-21c2-44ff-8880-8ba3e2c09f51",
  privacy: "023fccb2-88c1-4e7c-b73d-0e8879ea53fe",
} as const;
