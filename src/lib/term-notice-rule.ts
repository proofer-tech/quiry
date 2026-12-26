// 배포 알림 시각 규칙(서버와 배포 모달이 같이 쓴다. 의존성 없음)
// 약관 배포 때 고객에게 알리기(시안 TermItemPublish, TermItemPublishNotice). 서버가 시행일과 불리한 변경 여부로 보낼 시각을 계산한다.
// 같은 규칙을 DB(cmd_consent text_publish)도 다시 확인한다: 이 함수는 화면 미리보기와 큐 등록 지연 계산용이다.
export const noticeDays = (unfavorable: boolean) => (unfavorable ? 30 : 7);
const DAY = 86400_000, KST = 9 * 3600_000;
const kstDay = (d: Date) => new Date(d.getTime() + KST).toISOString().slice(0, 10);

// 시행일(YYYY-MM-DD) 7일 전(불리한 변경은 30일 전) 오전 10시(한국 시각). 그 날이 오늘보다 이르면 ok=false(알림을 고를 수 없다).
// 오늘이고 10시가 지났으면 지금 보낸다(at=now). ponytail: 공휴일과 발송 시간대는 보지 않는다
export function noticeSchedule(effectiveOn: string, unfavorable: boolean, now: Date): { ok: boolean; notifyOn: string; at: Date } {
  const notifyOn = new Date(Date.parse(`${effectiveOn}T00:00:00Z`) - noticeDays(unfavorable) * DAY).toISOString().slice(0, 10);
  const at = new Date(Math.max(now.getTime(), Date.parse(`${notifyOn}T10:00:00+09:00`)));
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
// 버전 표 행에 "고지 없음"을 보일지: 시행일이 아직 남았고 고지(notify_at)가 없는 판. 붙이는 단추는 여기에 더해 쓰기 권한과 noticeSchedule.ok 가 필요하다.
export const showNoNotice = (v: { notified: boolean; effective_on: string }, today: string) => !v.notified && v.effective_on > today;
