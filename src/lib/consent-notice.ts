// 동의 안내 메일(처리 결과 통지, 재확인 안내) 채우기. 시안 ConsentNoticeMails 의 순서: 사이트 이름 머리말, 보내는 쪽 표, 동의 날짜.
// 템플릿 문구는 고치지 못하고, 아래 값만 발송 때 채워진다. 의존성이 없어 스크립트 테스트가 바로 불러 쓴다(scripts/test-consent-notice.ts).
import type { Block } from "./send-blocks";

export type NoticeKind = "consent_result" | "consent_reconfirm";
export type NoticeFacts = {
  site: string; // 사이트 이름(보내는 쪽 이름)
  company?: string; // 회사 이름. 있으면 보내는 쪽 표에 괄호로 붙는다
  requestLabel: string; // 요청 이름: 메일 광고 수신 동의
  requestedOn: Date; // 요청한 날, 처음 동의한 날
  resultLabel?: string; // 처리 결과: 수신 동의 처리 완료
  labels: { sender: string; request: string; requestedOn: string; result: string }; // 표 머리 글자(i18n 에서 온다)
  // 한 통에 여러 항목을 알릴 때(처리 결과): 항목마다 표 세 줄. 있으면 requestLabel, requestedOn, resultLabel 대신 쓴다
  rows?: { label: string; on: Date; result: string }[];
  // 재확인 본문의 항목 이름. 템플릿 문구의 "광고 메일 수신"을 바꾼다
  what?: string;
  // 재확인에 항목이 둘 이상일 때: 첫 문단 대신 lead 와 항목별 동의 날짜를 싣는다
  agreed?: { lead: string; rows: { label: string; on: Date }[] };
};

// 2026. 12. 14 (한국 시각)
export const noticeDate = (d: Date) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(d).replace(/\.\s*/g, ". ").replace(/\. $/, "").replace(/\. 0/g, ". ").replace(/^(\d{4}\. )0/, "$1");

const row = (k: string, v: string): Block => ({ type: "p", runs: [{ text: `${k}  `, b: true }, { text: v }] });

export function fillNotice(kind: NoticeKind, tpl: { subject: string; blocks: Block[] }, f: NoticeFacts): { subject: string; blocks: Block[] } {
  const on = noticeDate(f.requestedOn);
  const sub = (s: string) => (f.what ? s.replaceAll("광고 메일 수신", f.what) : s).replaceAll("{사이트}", f.site).replaceAll("{동의일}", on);
  const blocks = tpl.blocks.map((b): Block => ("runs" in b ? { ...b, runs: b.runs.map((r) => ({ ...r, text: sub(r.text) })) } : b));
  const subject = `[${f.site}] ${sub(tpl.subject)}`;
  if (kind === "consent_reconfirm") {
    if (!f.agreed) return { subject, blocks };
    return { subject, blocks: [{ type: "p", runs: [{ text: sub(f.agreed.lead) }] }, ...f.agreed.rows.map((r) => row(r.label, noticeDate(r.on))), ...blocks.slice(1)] };
  }
  const sender = f.company ? `${f.site} (${f.company})` : f.site;
  const one = (label: string, date: string, result?: string) => [row(f.labels.request, label), row(f.labels.requestedOn, date), ...(result ? [row(f.labels.result, result)] : [])];
  const table = [row(f.labels.sender, sender), ...(f.rows ? f.rows.flatMap((r) => one(r.label, noticeDate(r.on), r.result)) : one(f.requestLabel, on, f.resultLabel))];
  return { subject, blocks: [...blocks.slice(0, 1), ...table, ...blocks.slice(1)] };
}
