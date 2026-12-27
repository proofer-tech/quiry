import { consentEvidence } from "@/lib/consent-evidence";
import "server-only";
import { db, must, rpc } from "@/lib/db";
import { csvCell } from "@/lib/import-csv";
import { versionName } from "@/lib/term-version";
import { termSites } from "@/lib/consent-items";

// 고객 상세 수신 동의 탭(D37). 읽기는 consents 와 consent_events 에서, 직접 입력은 cmd_consent 의 manual 로만 쓴다.
export type ConsentEvent = { id: number; item_id: string; kind: "granted" | "withdrawn"; source: string; meta: Record<string, unknown>; occurred_at: string; text_id: string | null; import_id?: string | null; undone_at?: string | null; history_only?: boolean };
// 지금 상태와 처음 동의한 때에 세는 이력: 되돌리지 않았고, 거부한 고객의 동의를 이력으로만 남긴 것이 아닌 것
export const isLiveEvent = (e: { undone_at?: string | null; history_only?: boolean }) => !e.undone_at && !e.history_only;
// 동의 안내 발송 기록(cmd_consent_notice). 결과는 발송 상태를 따라간다
export type ConsentNotice = { id: string; item_id: string; event_id: number | null; kind: "result" | "reconfirm" | "change"; email: string; status: string; sent_at: string | null; created_at: string };
export type ConsentView = {
  notices: (ConsentNotice & { item: string; at: string })[];
  items: { id: string; name: string; template_key: string | null; widget_id: string; site: string }[]; // site: 항목이 속한 사이트 이름
  sites: Map<string, string>; // 사이트 id -> 이름
  status: Map<string, { status: "granted" | "withdrawn"; text_id: string | null; at: string }>; // at: 그 상태를 만든 이벤트의 occurred_at
  first: Map<string, string>; // 항목별 처음 동의한 때
  events: (ConsentEvent & { imported_at: string | null; item: string; version: string | null; note: string | null; body: string | null; sha: string | null })[];
  latest: Map<string, string>; // 항목별 배포한 가장 새 버전 이름
  versions: Map<string, string>; // 문구 id -> 버전 이름
};

export async function contactConsent(wsId: string, contactId: string): Promise<ConsentView> {
  const [items, cons, evs, txt, nts, sites] = await Promise.all([
    db().from("consent_items").select("id,name,template_key,widget_id").eq("workspace_id", wsId).order("created_at").order("id"),
    db().from("consents").select("item_id,status,text_id,event_id").eq("workspace_id", wsId).eq("contact_id", contactId),
    // ponytail: 이력은 최근 500건만. 고객 한 명이 그 이상 바꾸는 일은 드물다
    db().from("consent_events").select("id,item_id,text_id,kind,source,meta,occurred_at,import_id,undone_at,history_only").eq("workspace_id", wsId).eq("contact_id", contactId).is("locked_at", null).order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(500),
    db().from("consent_texts").select("id,item_id,version,effective_on,seq,deploy_note,published_at,body,body_sha256").eq("workspace_id", wsId),
    db().from("consent_notices").select("id,item_id,event_id,kind,email,status,sent_at,created_at").eq("workspace_id", wsId).eq("contact_id", contactId).order("created_at", { ascending: false }).limit(500),
    termSites(wsId),
  ]);
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const it = (must(items) as Omit<ConsentView["items"][number], "site">[]).map((x) => ({ ...x, site: siteName.get(x.widget_id) ?? "" }));
  // 사이트가 둘 이상이면 같은 이름 항목이 사이트마다 있으니 이력과 안내에는 사이트 이름을 붙인다
  const name = new Map(it.map((x) => [x.id, sites.length > 1 && x.site ? `${x.name} (${x.site})` : x.name]));
  const tx = must(txt) as { id: string; item_id: string; version: string; effective_on: string; seq: number; deploy_note: string | null; published_at: string | null; body: string; body_sha256: string }[];
  const ver = (x: (typeof tx)[number]) => x.version || versionName(x.effective_on, x.seq);
  const versions = new Map(tx.map((x) => [x.id, ver(x)]));
  const latest = new Map<string, string>();
  for (const x of tx.filter((y) => y.published_at).sort((a, b) => (a.effective_on + a.seq).localeCompare(b.effective_on + b.seq))) latest.set(x.item_id, ver(x));
  const notes = new Map(tx.map((x) => [x.id, x.deploy_note]));
  const byId = new Map(tx.map((x) => [x.id, x]));
  const rows = must(evs) as ConsentEvent[];
  // 가져온 시각: meta 에 없으면(열이 생기기 전의 가져오기 포함) 가져오기를 만든 시각이다
  const importOf = (e: ConsentEvent) => e.import_id ?? (typeof e.meta.import_id === "string" ? e.meta.import_id : null);
  const importIds = [...new Set(rows.filter((e) => !e.meta.imported_at).map(importOf).filter((x): x is string => !!x && /^[0-9a-f-]{36}$/i.test(x)))];
  const imports = importIds.length ? (must(await db().from("imports").select("id,created_at").eq("workspace_id", wsId).in("id", importIds.slice(0, 100))) as { id: string; created_at: string }[]) : [];
  const importedOn = new Map(imports.map((i) => [i.id, i.created_at]));
  const events = rows.map((e) => ({ ...e, imported_at: typeof e.meta.imported_at === "string" ? e.meta.imported_at : importedOn.get(importOf(e) ?? "") ?? null, item: name.get(e.item_id) ?? "", version: e.text_id ? versions.get(e.text_id) ?? null : null, note: e.text_id ? notes.get(e.text_id) ?? null : null, body: e.text_id ? byId.get(e.text_id)?.body ?? null : null, sha: e.text_id ? byId.get(e.text_id)?.body_sha256 ?? null : null }));
  const first = new Map<string, string>();
  for (const e of [...events].reverse()) if (e.kind === "granted" && isLiveEvent(e) && !first.has(e.item_id)) first.set(e.item_id, e.occurred_at);
  // consents.updated_at 은 쓴 때(가져온 동의는 가져온 때)라, 상태의 시각은 event_id 가 가리키는 이벤트에서 읽는다
  const cur = must(cons) as { item_id: string; status: "granted" | "withdrawn"; text_id: string | null; event_id: number }[];
  const times = await eventTimes(cur.map((c) => c.event_id));
  const status = new Map(cur.map((c) => [c.item_id, { status: c.status, text_id: c.text_id, at: times.get(c.event_id)! }]));
  const notices = (must(nts) as ConsentNotice[]).map((n) => ({ ...n, item: name.get(n.item_id) ?? "", at: n.sent_at ?? n.created_at }));
  return { items: it, sites: siteName, status, first, events, notices, latest, versions };
}

// 이벤트 id -> occurred_at
export async function eventTimes(ids: number[]): Promise<Map<number, string>> {
  const at = new Map<number, string>();
  for (let i = 0; i < ids.length; i += 100) for (const e of must(await db().from("consent_events").select("id,occurred_at").in("id", ids.slice(i, i + 100))) as { id: number; occurred_at: string }[]) at.set(e.id, e.occurred_at);
  return at;
}

// 직접 입력: 경로와 증빙이 없으면 저장하지 않는다(DB 의 cmd_consent 도 한 번 더 막는다)
export async function manualConsent(wsId: string, actor: string, a: { contact_id: string; item_id: string; path: string; evidence: string; occurred_at?: string; site_id?: string }) {
  return rpc("cmd_consent", { p_ws: wsId, p_actor: actor, p_action: "manual", p_args: { contact_id: a.contact_id, item_id: a.item_id, path: a.path, evidence: a.evidence, occurred_at: a.occurred_at || undefined, meta: { ...(a.site_id ? { site_id: a.site_id } : {}), ...(await consentEvidence("operator")) } } });
}

export const MANUAL_PATHS = ["phone", "paper", "event"] as const;
// 이력 줄 증빙: 직접 입력은 '직접 입력 · 경로 · 증빙', 가져오기 등은 증빙만 보인다. 사전에 없는 경로 값은 그대로 보인다(예: 옛 '스티비 가져오기').
// 스티비 수신동의일 없음 증빙은 저장된 한국어 문구라 사전 문구로 바꿔 보인다
export function consentEvidenceText(source: string, meta: { path?: string; evidence?: string }, C: (k: string, v?: Record<string, string>) => string): string | null {
  if (!meta.evidence) return null;
  if (source === "manual") return C("manualBy", { path: meta.path ? ((MANUAL_PATHS as readonly string[]).includes(meta.path) ? C(`m.path.${meta.path}`) : meta.path) : "", evidence: meta.evidence });
  const sb = /^스티비에서 옮김, 수신동의일 없음 \((.*)\)$/.exec(meta.evidence);
  return sb ? C("stibeeNoDate", { via: sb[1] === "가져온 시각" ? C("importedAt") : sb[1] }) : meta.evidence;
}

// 동의 이력과 안내 기록을 시각 내림차순으로 섞는다(같은 시각이면 동의 이력이 먼저)
export type TimelineRow = { t: "event"; at: string; e: ConsentView["events"][number] } | { t: "notice"; at: string; n: ConsentView["notices"][number] };
export const consentTimeline = (v: ConsentView): TimelineRow[] =>
  [...v.events.map((e) => ({ t: "event" as const, at: e.occurred_at, e })), ...v.notices.map((n) => ({ t: "notice" as const, at: n.at, n }))]
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.t === b.t ? 0 : a.t === "event" ? -1 : 1));

// 이력 CSV: 앞에 BOM 을 붙여 엑셀에서 한글이 깨지지 않게 한다
export function consentCsv(v: ConsentView, head: string[], undone: string, historyOnly: string): string {
  // 열(19개): at, item, kind, source, version, deploy_note, path, evidence, notice_kind, notice_to, notice_result, body, body_sha256, ip, ua, actor, subject_ip, state, date_column.
  // 9~11열(notice_*)은 안내 기록 행에만, 나머지는 at, item, kind 를 빼면 동의 이력 행에만 채운다. state 는 되돌린 이력(undone)이나 거부 때문에 이력만 남은 동의(historyOnly)의 표시이고 둘 다면 undone 이다.
  // date_column 은 동의한 시각으로 쓴 가져오기 파일의 열 이름이다. 새 열은 뒤에 붙인다. 두 종류의 행은 시각 내림차순으로 섞인다
  const rows = consentTimeline(v).map((r) => r.t === "event"
    ? [r.e.occurred_at, r.e.item, r.e.kind, r.e.source, r.e.version ?? "", r.e.note ?? "", r.e.meta.path ?? "", r.e.meta.evidence ?? "", "", "", "", r.e.body ?? "", r.e.sha ?? "", r.e.meta.ip ?? "", r.e.meta.ua ?? "", r.e.meta.by === "operator" ? "operator" : "customer", r.e.meta.subject_ip ?? "", r.e.undone_at ? undone : r.e.history_only ? historyOnly : "", r.e.meta.date_column ?? ""]
    : [r.n.at, r.n.item, "notice", "", "", "", "", "", r.n.kind, r.n.email, r.n.status, "", "", "", "", "", "", "", ""]);
  return "﻿" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
