// 도메인 DNS 값 표시와 복사 문자열(순수 함수, 클라이언트도 쓴다). 레코드 타입은 send-domains.ts 의 DnsRecord 와 같다.
export type Rec = { type: "CNAME" | "MX" | "TXT"; name: string; value: string; priority?: number; purpose: string; required: boolean };

// 기본 표: DKIM 필수 3줄과 권장 DMARC. MAIL FROM(MX, SPF)은 고급을 열었을 때만 더한다.
export const visibleRecords = (rs: Rec[], advanced: boolean): Rec[] => rs.filter((r) => advanced || (r.purpose !== "mail_from" && r.purpose !== "spf"));
// 값 칸에 보이는 문자열: TXT 는 따옴표로 감싼다. 줄 복사도 이 문자열을 쓴다.
export const shownValue = (r: Rec): string => (r.type === "TXT" ? `"${r.value}"` : r.type === "MX" ? `${r.priority ?? 10} ${r.value}` : r.value);
// 전부 복사: 줄마다 `종류<탭>이름<탭>값`
export const copyAll = (rs: Rec[]): string => rs.map((r) => [r.type, r.name, shownValue(r)].join("\t")).join("\n");
// 존 파일(BIND): 줄마다 `이름. IN TTL 종류 값`. CNAME 과 MX 의 대상은 끝 점을 붙여 절대 이름으로 쓴다.
export const bindZone = (rs: Rec[], ttl = 3600): string =>
  rs.map((r) => `${r.name}. IN ${ttl} ${r.type} ${r.type === "CNAME" ? `${r.value}.` : r.type === "MX" ? `${r.priority ?? 10} ${r.value}.` : `"${r.value}"`}`).join("\n");
// 레코드별 확인 상태: dkim 은 dkim_status, mail_from 과 spf 는 mail_from_status, dmarc 는 확인 대상이 아니라 null.
export type RecState = "success" | "failed" | "pending";
export const recStatus = (purpose: string, dkim: string | null, mailFrom: string | null): RecState | null => {
  if (purpose === "dmarc" || purpose === "ownership") return null; // ownership 판정은 다음 티켓
  const s = purpose === "dkim" ? dkim : mailFrom;
  return s === "success" ? "success" : s === "failed" ? "failed" : "pending";
};
