// 도메인 DNS 값 표시와 복사 문자열(순수 함수, 클라이언트도 쓴다). 레코드 타입은 send-domains.ts 의 DnsRecord 와 같다.
export type Rec = { type: "CNAME" | "MX" | "TXT"; name: string; value: string; priority?: number; purpose: string; required: boolean };

// 소유 확인 TXT 를 맨 앞에 둔다(저장된 순서는 그대로, 나머지 순서도 그대로).
export const ownershipFirst = <R extends { purpose: string }>(rs: R[]): R[] => [...rs.filter((r) => r.purpose === "ownership"), ...rs.filter((r) => r.purpose !== "ownership")];
// 기본 표: 소유 확인 TXT, DKIM 필수 3줄과 권장 DMARC. MAIL FROM(MX, SPF)은 고급을 열었을 때만 더한다.
export const visibleRecords = (rs: Rec[], advanced: boolean): Rec[] => ownershipFirst(rs).filter((r) => advanced || (r.purpose !== "mail_from" && r.purpose !== "spf"));
// 값 칸에 보이는 문자열: TXT 는 따옴표로 감싼다. 줄 복사도 이 문자열을 쓴다.
export const shownValue = (r: Rec): string => (r.type === "TXT" ? `"${r.value}"` : r.type === "MX" ? `${r.priority ?? 10} ${r.value}` : r.value);
// 전부 복사: 줄마다 `종류<탭>이름<탭>값`
export const copyAll = (rs: Rec[]): string => rs.map((r) => [r.type, r.name, shownValue(r)].join("\t")).join("\n");
// 존 파일(BIND): 줄마다 `이름. IN TTL 종류 값`. CNAME 과 MX 의 대상은 끝 점을 붙여 절대 이름으로 쓴다.
export const bindZone = (rs: Rec[], ttl = 3600): string =>
  rs.map((r) => `${r.name}. IN ${ttl} ${r.type} ${r.type === "CNAME" ? `${r.value}.` : r.type === "MX" ? `${r.priority ?? 10} ${r.value}.` : `"${r.value}"`}`).join("\n");
// 레코드별 확인 상태: ownership 은 txt_status, dkim 은 dkim_status, mail_from 과 spf 는 mail_from_status, dmarc 는 확인 대상이 아니라 null.
export type RecState = "success" | "failed" | "pending";
export const recStatus = (purpose: string, dkim: string | null, mailFrom: string | null, txt?: string | null): RecState | null => {
  if (purpose === "dmarc") return null;
  const s = purpose === "ownership" ? txt : purpose === "dkim" ? dkim : mailFrom;
  return s === "success" ? "success" : s === "failed" ? "failed" : "pending";
};
// 도메인 단위 확인 상태: 소유 확인 TXT 와 DKIM 을 따로 본다. TXT 가 확인되기 전에는 DKIM 값이 아직 없다.
type DomLike = { status: string; txt_status?: string | null; dkim_status: string | null; mail_from_status: string | null; dns_records: Rec[] };
export const txtState = (d: DomLike): RecState => (d.txt_status === "success" ? "success" : "pending");
export const dkimState = (d: DomLike): RecState => (d.dkim_status === "success" ? "success" : d.dkim_status === "failed" ? "failed" : "pending");
// 인증되지 않은 이유: txt_unverified(소유 확인 TXT 미확인), dkim_unverified(TXT 는 확인, DKIM 미확인). verified 는 null.
export type DomainReason = "txt_unverified" | "dkim_unverified" | null;
export const domainReason = (d: DomLike): DomainReason => (d.status === "verified" ? null : txtState(d) !== "success" ? "txt_unverified" : "dkim_unverified");
// API 와 MCP 가 돌려주는 모양: 레코드마다 status, 소유 확인 TXT 가 맨 앞, 도메인마다 txt_state, dkim_state, reason.
export const domainOut = <D extends DomLike>(d: D) => ({
  ...d,
  dns_records: ownershipFirst(d.dns_records).map((r) => ({ ...r, status: recStatus(r.purpose, d.dkim_status, d.mail_from_status, d.txt_status) })),
  txt_state: txtState(d), dkim_state: dkimState(d), reason: domainReason(d),
});
