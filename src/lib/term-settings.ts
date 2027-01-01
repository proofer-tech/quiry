import { hasFeature, type PlanRef } from "./plan-table";
// 약관과 동의 설정(순수 함수, 시험 대상): quiry 표시, 자동 통지, 재확인 스위치와 Free/Business 범위. 결정 D32, D33, D40.
// 값은 workspaces.settings.term 에 둔다. 요금제가 Business 가 아니면 저장된 값이 있어도 quiry 표시는 켜짐, 자동 통지와 재확인은 꺼짐으로 읽는다(내려갔다 올라와도 값이 남는다).
export type Switch = { on: boolean; by: string | null; at: string | null }; // 켜고 끈 사람(계정 id)과 시각
export type TermSettings = { showQuiry: boolean; autoNotice: Switch; reconfirm: Switch };
// from: 사이트(widgets.id) 하나의 약관 메일 보내는 주소. term 이면 noreply@term.quiry.me, 아니면 자기 도메인(기본)
export type TermPatch = { showQuiry?: boolean; autoNotice?: boolean; reconfirm?: boolean; from?: { widgetId: string; term: boolean } };
export type TermResult = { ok: true; term: Record<string, unknown> } | { ok: false; code: "partner_only" };

const OFF: Switch = { on: false, by: null, at: null };
const sw = (v: unknown): Switch => {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return { on: o.on === true, by: typeof o.by === "string" ? o.by : null, at: typeof o.at === "string" ? o.at : null };
};
const raw = (settings: unknown): Record<string, unknown> => {
  const t = (settings as { term?: unknown } | null)?.term;
  return t && typeof t === "object" && !Array.isArray(t) ? (t as Record<string, unknown>) : {};
};

// 이 사이트가 noreply@term.quiry.me 를 골랐는가. 고른 사이트만 settings.term.term_from[사이트 id]=true 로 남고 요금제로 잠그지 않는다
export const termFromChosen = (settings: unknown, widgetId: string | null): boolean =>
  !!widgetId && (raw(settings).term_from as Record<string, unknown> | undefined)?.[widgetId] === true;

// 요금제를 반영해 지금 효력이 있는 값
export function readTerm(settings: unknown, plan: PlanRef): TermSettings {
  const t = raw(settings);
  const notice = hasFeature(plan, "consent_notice_mail");
  return {
    showQuiry: hasFeature(plan, "hide_brand_term") ? t.show_quiry !== false : true,
    autoNotice: notice ? sw(t.auto_notice) : { ...OFF, ...sw(t.auto_notice), on: false },
    reconfirm: notice ? sw(t.reconfirm) : { ...OFF, ...sw(t.reconfirm), on: false },
  };
}
// 공개 약관 페이지, 모달, 전체 레이어, 임베드가 아래에 quiry 표시를 보일지
export const termShowsBrand = (settings: unknown, plan: PlanRef) => readTerm(settings, plan).showQuiry;

// 바꿀 값을 합쳐 새 settings.term 을 만든다. Free 에서 끄기 방향이 아닌 변경(표시 끄기, 스위치 켜기)은 거절한다(D33).
export function applyTerm(settings: unknown, plan: PlanRef, patch: TermPatch, actor: string, now: Date): TermResult {
  const cur = raw(settings);
  const out: Record<string, unknown> = { ...cur };
  const brand = hasFeature(plan, "hide_brand_term"), partner = hasFeature(plan, "consent_notice_mail");
  if (patch.showQuiry !== undefined) {
    if (!brand && patch.showQuiry === false) return { ok: false, code: "partner_only" };
    if (brand) out.show_quiry = patch.showQuiry;
  }
  for (const [key, field] of [["autoNotice", "auto_notice"], ["reconfirm", "reconfirm"]] as const) {
    const want = patch[key];
    if (want === undefined) continue;
    if (!partner) { if (want) return { ok: false, code: "partner_only" }; continue; }
    if (sw(cur[field]).on === want) continue; // 같은 값이면 기록을 바꾸지 않는다
    out[field] = { on: want, by: actor, at: now.toISOString() };
  }
  if (patch.from) {
    const map = { ...(cur.term_from as Record<string, true> | undefined) };
    if (patch.from.term) map[patch.from.widgetId] = true;
    else delete map[patch.from.widgetId];
    out.term_from = map;
  }
  return { ok: true, term: out };
}

// 안내 메일을 보내는 때(D27): 고객이 고르는 것은 이것뿐이다. 문구는 발송의 시스템 템플릿이라 고칠 수 없다.
// 처리 결과 통지는 처리 직후(now) 또는 7일 뒤(d7), 재확인 안내는 2년이 되기 30일 전 또는 14일 전. 둘 다 법정 기한 안이다.
export type NoticeWhen = { result: "now" | "d7"; reconfirm: 30 | 14 };
export type NoticePatch = { result?: string; reconfirm?: number };
export const readNotice = (settings: unknown): NoticeWhen => {
  const t = raw(settings);
  return { result: t.result_when === "d7" ? "d7" : "now", reconfirm: t.reconfirm_lead_days === 14 ? 14 : 30 };
};
export function applyNotice(settings: unknown, plan: PlanRef, patch: NoticePatch): TermResult | { ok: false; code: "invalid" } {
  if (!hasFeature(plan, "consent_notice_mail")) return { ok: false, code: "partner_only" };
  const out: Record<string, unknown> = { ...raw(settings) };
  if (patch.result !== undefined) { if (patch.result !== "now" && patch.result !== "d7") return { ok: false, code: "invalid" }; out.result_when = patch.result; }
  if (patch.reconfirm !== undefined) { if (patch.reconfirm !== 30 && patch.reconfirm !== 14) return { ok: false, code: "invalid" }; out.reconfirm_lead_days = patch.reconfirm; }
  return { ok: true, term: out };
}
