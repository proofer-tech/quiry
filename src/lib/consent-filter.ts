// 고객 목록 "동의" 필터: 주소 값(ci 항목, cch 채널, cst 상태, csite 사이트, cver 버전)을 조건으로 바꾸고 고객 한 명이 맞는지 판정한다.
// 서버 전용 코드가 없어 스크립트 테스트가 바로 불러 쓴다(scripts/test-consent-filter.ts).
export type ConsentStatus = "granted" | "none" | "withdrawn" | "reconfirm"; // 동의함, 동의 안 함, 철회, 재확인 필요
export type ConsentChannel = "mail" | "sms";
export type ConsentCond = { item: string; channels: ConsentChannel[]; statuses: ConsentStatus[]; site?: string; version?: string };
export const CONSENT_STATUSES: ConsentStatus[] = ["granted", "none", "withdrawn", "reconfirm"];
export const CONSENT_CHANNELS: ConsentChannel[] = ["mail", "sms"];
// 채널은 기본 템플릿 항목에만 있다. 직접 만든 항목과 개인정보 항목은 채널이 없다
export const CHANNEL_OF: Record<string, ConsentChannel> = { marketing_email: "mail", marketing_sms: "sms", night_ad: "sms" };

const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
const UUID = /^[0-9a-f-]{36}$/i;

// 항목이 없거나 uuid 가 아니면 조건이 없다(나머지 값은 항목 없이는 뜻이 없다)
export function parseConsent(sp: Record<string, string | string[] | undefined>): ConsentCond | undefined {
  const item = many(sp.ci)[0];
  if (!item || !UUID.test(item)) return undefined;
  const site = many(sp.csite)[0], version = many(sp.cver)[0];
  return {
    item, channels: many(sp.cch).filter((x): x is ConsentChannel => (CONSENT_CHANNELS as string[]).includes(x)),
    statuses: many(sp.cst).filter((x): x is ConsentStatus => (CONSENT_STATUSES as string[]).includes(x)),
    site: site && UUID.test(site) ? site : undefined, version: version?.slice(0, 40) || undefined,
  };
}
// 주소 쪽 표현(필터 폼 값, 저장된 검색과 같은 모양)
export function consentParams(c: ConsentCond | undefined): Record<string, string[]> {
  return c ? { ci: [c.item], cch: c.channels, cst: c.statuses, csite: c.site ? [c.site] : [], cver: c.version ? [c.version] : [] } : { ci: [], cch: [], cst: [], csite: [], cver: [] };
}

export type ConsentRow = { status: "granted" | "withdrawn"; text_id: string | null };
// 지금 상태. 기록이 없으면 동의 안 함, 동의했어도 가장 새 문구가 아닌 문구에 한 것이면 재확인 필요
export function consentState(row: ConsentRow | undefined, latestTextId: string | null): ConsentStatus {
  if (!row) return "none";
  if (row.status === "withdrawn") return "withdrawn";
  return latestTextId && row.text_id !== latestTextId ? "reconfirm" : "granted";
}

export type ConsentFacts = {
  channelOfItem: ConsentChannel | null; latestTextId: string | null; versionOfText: Map<string, string>;
  rowOf: (contactId: string) => ConsentRow | undefined; // 조건 항목에 대한 고객의 기록
  flagged?: { has(contactId: string): boolean }; // 2년 재확인이나 처리 결과 통지를 직접 챙겨야 하는 고객(consent-due.ts)
};

export function consentMatch(c: ConsentCond, f: ConsentFacts, contact: { id: string; sites: string[] }): boolean {
  if (c.channels.length && (!f.channelOfItem || !c.channels.includes(f.channelOfItem))) return false;
  if (c.site && !contact.sites.includes(c.site)) return false;
  const row = f.rowOf(contact.id);
  // '재확인 필요'는 지금 상태와 겹칠 수 있다(동의했거나 철회했는데 챙길 것이 남은 고객)
  if (c.statuses.length && !c.statuses.includes(consentState(row, f.latestTextId)) && !(c.statuses.includes("reconfirm") && f.flagged?.has(contact.id))) return false;
  if (c.version && (!row?.text_id || f.versionOfText.get(row.text_id) !== c.version)) return false;
  return true;
}
