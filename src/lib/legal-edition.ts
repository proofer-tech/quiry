// 공개 약관 페이지의 판 고르기(순수 함수, 시험 대상). 판 목록은 consent_texts 의 배포 버전에서 만든다.
// 현재 = 시행일이 오늘 이전인 마지막 버전(term-public classify 와 같은 규칙), 시행 예정 = 그 뒤 버전.
import { classify, kstToday, type PubText } from "./term-public";

export type LegalText = PubText & { posted_on: string | null };
export type Edition = { text: LegalText; date: string; effective: string; state: "current" | "upcoming" | "past" };
export type EditionView = { list: Edition[]; shown: Edition | null; inForce: boolean };

// 게시일: posted_on, 없으면 배포일(published_at 의 한국 날짜)
export const postedOf = (t: LegalText) => t.posted_on ?? kstToday(new Date(t.published_at));

// v: 버전 이름(2026-12-09-1) 또는 게시일(2026-12-02). 게시일이 겹치면 그날 가장 뒤 버전을 연다. 못 찾으면 null
export function pickEdition(texts: LegalText[], today: string, v?: string | null): EditionView {
  const view = classify(texts, today);
  const byId = new Map(texts.map((t) => [t.id, t]));
  const mk = (l: { id: string }, state: Edition["state"]): Edition => {
    const t = byId.get(l.id)!;
    return { text: t, date: postedOf(t), effective: t.effective_on, state };
  };
  // 새 판이 앞: 시행 예정(늦은 것 먼저), 현재, 이전
  const list = [...[...view.upcoming].reverse().map((l) => mk(l, "upcoming")), ...(view.current ? [mk(view.current, "current")] : []), ...view.past.map((l) => mk(l, "past"))];
  const def = list.find((e) => e.state === "current") ?? list.at(-1) ?? null; // 현재가 없으면 가장 빠른 예정 판
  const shown = v ? list.find((e) => e.text.version === v) ?? list.find((e) => e.date === v) ?? null : def;
  return { list, shown, inForce: !!view.current };
}
