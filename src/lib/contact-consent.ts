import "server-only";
import { db, must, rpc } from "@/lib/db";
import { csvCell } from "@/lib/import-csv";
import { versionName } from "@/lib/term-version";

// 고객 상세 수신 동의 탭(D37). 읽기는 consents 와 consent_events 에서, 직접 입력은 cmd_consent 의 manual 로만 쓴다.
export type ConsentEvent = { id: number; item_id: string; kind: "granted" | "withdrawn"; source: string; meta: Record<string, unknown>; occurred_at: string; text_id: string | null };
export type ConsentView = {
  items: { id: string; name: string; template_key: string | null }[];
  status: Map<string, { status: "granted" | "withdrawn"; text_id: string | null; at: string }>;
  first: Map<string, string>; // 항목별 처음 동의한 때
  events: (ConsentEvent & { item: string; version: string | null; note: string | null })[];
  latest: Map<string, string>; // 항목별 배포한 가장 새 버전 이름
  versions: Map<string, string>; // 문구 id -> 버전 이름
};

export async function contactConsent(wsId: string, contactId: string): Promise<ConsentView> {
  const [items, cons, evs, txt] = await Promise.all([
    db().from("consent_items").select("id,name,template_key").eq("workspace_id", wsId).order("created_at").order("id"),
    db().from("consents").select("item_id,status,text_id,updated_at").eq("workspace_id", wsId).eq("contact_id", contactId),
    // ponytail: 이력은 최근 500건만. 고객 한 명이 그 이상 바꾸는 일은 드물다
    db().from("consent_events").select("id,item_id,text_id,kind,source,meta,occurred_at").eq("workspace_id", wsId).eq("contact_id", contactId).order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(500),
    db().from("consent_texts").select("id,item_id,version,effective_on,seq,deploy_note,published_at").eq("workspace_id", wsId),
  ]);
  const it = must(items) as ConsentView["items"];
  const name = new Map(it.map((x) => [x.id, x.name]));
  const tx = must(txt) as { id: string; item_id: string; version: string; effective_on: string; seq: number; deploy_note: string | null; published_at: string | null }[];
  const ver = (x: (typeof tx)[number]) => x.version || versionName(x.effective_on, x.seq);
  const versions = new Map(tx.map((x) => [x.id, ver(x)]));
  const latest = new Map<string, string>();
  for (const x of tx.filter((y) => y.published_at).sort((a, b) => (a.effective_on + a.seq).localeCompare(b.effective_on + b.seq))) latest.set(x.item_id, ver(x));
  const notes = new Map(tx.map((x) => [x.id, x.deploy_note]));
  const events = (must(evs) as ConsentEvent[]).map((e) => ({ ...e, item: name.get(e.item_id) ?? "", version: e.text_id ? versions.get(e.text_id) ?? null : null, note: e.text_id ? notes.get(e.text_id) ?? null : null }));
  const first = new Map<string, string>();
  for (const e of [...events].reverse()) if (e.kind === "granted" && !first.has(e.item_id)) first.set(e.item_id, e.occurred_at);
  const status = new Map((must(cons) as { item_id: string; status: "granted" | "withdrawn"; text_id: string | null; updated_at: string }[]).map((c) => [c.item_id, { status: c.status, text_id: c.text_id, at: c.updated_at }]));
  return { items: it, status, first, events, latest, versions };
}

// 직접 입력: 경로와 증빙이 없으면 저장하지 않는다(DB 의 cmd_consent 도 한 번 더 막는다)
export async function manualConsent(wsId: string, actor: string, a: { contact_id: string; item_id: string; path: string; evidence: string; occurred_at?: string; site_id?: string }) {
  return rpc("cmd_consent", { p_ws: wsId, p_actor: actor, p_action: "manual", p_args: { contact_id: a.contact_id, item_id: a.item_id, path: a.path, evidence: a.evidence, occurred_at: a.occurred_at || undefined, meta: a.site_id ? { site_id: a.site_id } : {} } });
}

export const MANUAL_PATHS = ["phone", "paper", "event"] as const;

// 이력 CSV: 앞에 BOM 을 붙여 엑셀에서 한글이 깨지지 않게 한다
export function consentCsv(v: ConsentView, head: string[]): string {
  const rows = v.events.map((e) => [e.occurred_at, e.item, e.kind, e.source, e.version ?? "", e.note ?? "", e.meta.path ?? "", e.meta.evidence ?? ""]);
  return "﻿" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
