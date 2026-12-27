"use client";
// 고객 가져오기의 오른쪽 칸과 그 아래 버튼(시안 ImportGuide). 값은 모두 PlanView 에서 받고 다시 세지 않는다.
// ImportColumns 의 right 에 ImportPlanNumbers, foot 에 ImportPlanFoot 을 넣는다
import { useEffect, useRef, type ReactNode } from "react";
import type { PlanView } from "@/lib/import-ask";
import { ImportFoot, ImportNumbers, ImportSkipped } from "./ImportWindow";

export type NumbersLabels = Record<"locale" | "cap.contacts" | "cap.term" | "people" | "count" | "items" | "lines" | "more" | "line" | "new" | "existing" | "existing.value" | "ad_mail" | "ad_sms" | "opted_out" | "opted_out.value" | "terms" | "consents_existing" | "old_consents" | "items_new" | "tags_new" | "fields_new" | "mail_off" | "total" | "no_consent" | "skipped" | "open" | "close" | "download" | "limit" | "plan" | "consentedOnly" | "all" | "left" | "quiet" | "nothing" | "empty" | "go", string>;

const SHOWN = 5;
const fill = (s: string, n: number, L: NumbersLabels) => s.replace("{n}", n.toLocaleString(L.locale));

// 숫자 줄. 0 인 줄은 뺀다. done: 끝 화면(약관 화면에서도 만든 약관 이름을 보인다)
export function numberRows(view: PlanView, from: "lead" | "term" | "set", L: NumbersLabels, done = false) {
  const n = view.numbers;
  const rows: { k: string; v: ReactNode }[] = [];
  const row = (key: keyof NumbersLabels, value: number | null, unit: keyof NumbersLabels = "people") => {
    const k = L[key];
    if (value) rows.push({ k, v: fill(L[unit], value, L) });
    else if (value === null && view.pending.includes(key as keyof PlanView["numbers"])) rows.push({ k, v: "-" });
  };
  const names = (key: keyof NumbersLabels, list: string[]) => { if (list.length) rows.push({ k: L[key], v: list.join(", ") }); };
  row("new", n.new);
  row("existing", n.existing, "existing.value");
  row("ad_mail", n.ad_mail);
  row("ad_sms", n.ad_sms);
  row("opted_out", n.opted_out, "opted_out.value");
  row("terms", n.terms);
  row("consents_existing", n.consents_existing, "count");
  row("old_consents", n.old_consents);
  if (done || from !== "term") names("items_new", n.items_new);
  row("tags_new", n.tags_new, "items");
  names("fields_new", n.fields_new);
  row("mail_off", n.mail_off);
  if (view.limit.over) row("total", view.limit.after);
  return rows;
}

export function ImportPlanNumbers({ view, from, labels: L, base, planHref, busy, consentedOnly, onConsentedOnly, onRefresh }: {
  view: PlanView & { token: string }; from: "lead" | "term" | "set"; labels: NumbersLabels;
  base: string; // /api/console/<ws>/import
  planHref: string; // 요금제 화면. 새 탭으로 연다
  busy?: boolean; // 가져오는 중(답을 바꿀 수 없다)
  consentedOnly: boolean; // answers.consented_only
  onConsentedOnly: (on: boolean) => void;
  onRefresh: () => void; // 같은 답을 다시 보내 다시 계산한다
}) {
  const n = view.numbers, { over, max, consented_only: only } = view.limit;
  // 요금제를 바꾸고 이 탭으로 돌아오면 다시 계산한다
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;
  useEffect(() => {
    if (!over) return;
    const back = () => { if (document.visibilityState === "visible") refresh.current(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [over]);

  const lines = (list: { row: number; reason: string }[]) => list.slice(0, SHOWN).map((s) => fill(L.line, s.row, L).replace("{reason}", () => s.reason));
  const more = (total: number) => (total > SHOWN ? fill(L.more, total - SHOWN, L) : undefined);
  const saved = n.consents_saved;
  return (
    <>
      <ImportNumbers
        caption={from === "term" ? L["cap.term"] : L["cap.contacts"]}
        value={from !== "term" ? fill(L.people, n.contacts, L) : saved === null ? "-" : fill(L.count, saved, L)}
        rows={numberRows(view, from, L)}
      >
        {n.no_consent > 0 && <ImportSkipped key="no_consent" label={L.no_consent} count={fill(L.people, n.no_consent, L)} lines={lines(view.no_consent)} more={more(n.no_consent)} openText={L.open} closeText={L.close} />}
        {n.skipped > 0 && <ImportSkipped key="skipped" label={L.skipped} count={fill(L.lines, n.skipped, L)} lines={lines(view.skipped)} more={more(n.skipped)} openText={L.open} closeText={L.close} download={{ href: `${base}?skips=${view.token}`, label: L.download }} />}
      </ImportNumbers>
      {over && max !== null && (
        <p className="ig-limit">{fill(L.limit, max, L)} <a className="ig-lk" href={planHref} target="_blank" rel="noopener">{L.plan}</a></p>
      )}
      {busy ? null : consentedOnly
        ? <button type="button" className="ig-lk ig-only" onClick={() => onConsentedOnly(false)}>{L.all}</button>
        : over && only && <button type="button" className="ig-lk ig-only" onClick={() => onConsentedOnly(true)}>{fill(L.consentedOnly, only.contacts, L)}</button>}
    </>
  );
}

export function ImportPlanFoot({ view, labels: L, reopened, onImport, progress, children }: {
  view: PlanView; labels: NumbersLabels;
  reopened: boolean; // 답한 질문이나 열 표를 [바꾸기]로 펼쳐 둔 동안
  onImport: () => void;
  progress?: Parameters<typeof ImportFoot>[0]["progress"];
  children?: ReactNode;
}) {
  const n = view.numbers.contacts;
  const note = view.left ? fill(L.left, view.left, L) : !n ? L.empty : view.nothing_to_save ? L.nothing : L.quiet;
  return (
    <ImportFoot
      note={<>{view.notices.filter((x) => x.code !== "consents_dropped").map((x) => <span key={x.code} className="ig-note">{x.text}</span>)}{note}</>}
      button={{ label: fill(L.go, n, L), disabled: !view.ready || reopened || !n, onClick: onImport }}
      progress={progress}
    >
      {children}
    </ImportFoot>
  );
}
