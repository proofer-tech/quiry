// 배포 알림 시각 규칙(서버와 배포 모달이 같이 쓴다. 의존성 없음)
// 약관 배포 때 고객에게 알리기(시안 TermItemPublish, TermItemPublishNotice). 서버가 시행일과 불리한 변경 여부로 보낼 시각을 계산한다.
// 같은 규칙을 DB(cmd_consent text_publish)도 다시 확인한다: 이 함수는 화면 미리보기와 큐 등록 지연 계산용이다.
export const noticeDays = (unfavorable: boolean) => (unfavorable ? 30 : 7);
// 실제로 보내는 날은 최소 기한보다 하루 앞이다. 기한 당일에 하루만 밀려도 약관의 기한을 어기기 때문이다
export const noticeLeadDays = (unfavorable: boolean) => noticeDays(unfavorable) + 1;
const DAY = 86400_000, KST = 9 * 3600_000;
const kstDay = (d: Date) => new Date(d.getTime() + KST).toISOString().slice(0, 10);
const before = (effectiveOn: string, days: number) => new Date(Date.parse(`${effectiveOn}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10);

// at: 시행일 8일 전(불리한 변경은 31일 전) 오전 10시(한국 시각). 그 시각이 지났으면 지금이다.
// notifyOn: 알릴 수 있는 마지막 날(7일 전, 불리한 변경은 30일 전). 그 날이 오늘보다 이르면 ok=false(알림을 고를 수 없다).
// ponytail: 공휴일과 발송 시간대는 보지 않는다
export function noticeSchedule(effectiveOn: string, unfavorable: boolean, now: Date): { ok: boolean; notifyOn: string; at: Date } {
  const notifyOn = before(effectiveOn, noticeDays(unfavorable));
  const at = new Date(Math.max(now.getTime(), Date.parse(`${before(effectiveOn, noticeLeadDays(unfavorable))}T10:00:00+09:00`)));
  return { ok: notifyOn >= kstDay(now), notifyOn, at };
}


// 고지 메일에 넣는 바뀐 이유. 코드는 고정 목록이고 custom(직접 쓰기)만 글을 받는다. DB(cmd_consent)도 같은 규칙으로 다시 확인한다
export const NOTICE_REASONS = ["feature", "law", "wording", "custom"] as const;
export const REASON_MAX = 200;
export type NoticeReason = { code: (typeof NOTICE_REASONS)[number]; text?: string | null };
// 입력을 저장값으로. 안 골랐으면 null, 코드가 목록 밖이거나 글이 안 맞으면 "invalid"
export function noticeReason(code: unknown, text?: unknown): NoticeReason | null | "invalid" {
  const s = typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
  if (!code) return s ? "invalid" : null;
  const c = NOTICE_REASONS.find((r) => r === code);
  if (!c || (c === "custom") !== !!s || s.length > REASON_MAX) return "invalid";
  return { code: c, text: s || null };
}
export const reasonArgs = (r: NoticeReason | null) => (r ? { notice_reason: r.code, ...(r.text ? { notice_reason_text: r.text } : {}) } : {});
// 시행일이 같고 더 나중에 게시한 판이 있으면 옛 판은 효력이 없다. 그중 가장 나중에 게시한 판을 준다(없으면 null). versions 는 게시한 판만
export type SameDayVer = { version: string; effective_on: string; published_at: string };
export function supersededBy<V extends SameDayVer>(v: SameDayVer, versions: V[]): V | null {
  let last: V | null = null;
  for (const o of versions) if (o.effective_on === v.effective_on && Date.parse(o.published_at) > Date.parse((last ?? v).published_at)) last = o;
  return last;
}
// 버전 표 행에 "고지 없음"을 보일지: 시행일이 아직 남았고 고지(notify_at)가 없으며 대체되지 않은 판. 붙이는 단추는 여기에 더해 쓰기 권한과 noticeSchedule.ok 가 필요하다.
export const showNoNotice = (v: SameDayVer & { notified: boolean }, today: string, versions: SameDayVer[]) => !v.notified && v.effective_on > today && !supersededBy(v, versions);

// 게시할 때 알리기 기본값(콘솔 미리 고름, MCP 는 notify 를 빼면 멈춤): 동의한 고객이 있고, 시행일이 고지 기한(7일)을 지킬 수 있고,
// 본문이 직전 비교 판(시행일이 앞선 가장 새 게시 판, term-notify pickCompare 와 같은 판정)과 다를 때. 옛 판 이관(posted_on, 지난 시행일)은 빠진다
export type PriorVer = { effectiveOn: string; same: boolean }; // 게시한 판(새것이 앞)과 새 본문이 같은지
const plain = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();
export const priorVers = (versions: { effective_on: string; body: string }[], body: string): PriorVer[] => versions.map((v) => ({ effectiveOn: v.effective_on, same: plain(v.body) === plain(body) }));
export function notifyByDefault(o: { consenters: number; effectiveOn: string; postedOn?: string | null; prior: PriorVer[] }, now: Date): boolean {
  if (o.postedOn || o.consenters <= 0 || !o.effectiveOn || !noticeSchedule(o.effectiveOn, false, now).ok) return false;
  const prev = o.prior.find((v) => v.effectiveOn < o.effectiveOn);
  return !!prev && !prev.same;
}
