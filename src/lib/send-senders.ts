import "server-only";
import { loadPlanTable } from "./plan-load";
import { hasFeature } from "./plan-table";
import { db, must } from "@/lib/db";

// 보내는 사람: 사이트마다 하나, 사이트 둘 이상 묶음은 Business 만, 주소는 verified 도메인에서만.
export type SenderRow = { id: string; workspace_id: string; name: string; local_part: string; domain_id: string; sites: string[]; address: string | null; reply_to: string | null; company: string | null; footer_address: string | null; contact: string | null; legacy?: boolean };
export type SenderInput = { name: string; local_part: string; domain_id: string; sites: string[]; channel?: "mail" | "sms"; reply_to?: string | null; company?: string | null; footer_address?: string | null; contact?: string | null };
export class SenderError extends Error {
  constructor(public code: "domain_required" | "forbidden" | "sms_unavailable" | "invalid" | "site_taken" | "not_found") { super(`sender_${code}`); }
}
type Raw = { id: string; workspace_id: string; name: string; local_part: string; domain_id: string; reply_to?: string | null; company?: string | null; address?: string | null; contact?: string | null };

const FOOT = [["reply_to", 254], ["company", 100], ["footer_address", 200], ["contact", 100]] as const;
const MAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
// 새 열: 들어온 키만 담고 빈 문자열은 null 로 저장한다. 답장 주소는 형식을 검사한다
function footCols(i: SenderInput) {
  const o: Record<string, string | null> = {};
  for (const [k, n] of FOOT) {
    if (!(k in i) || i[k] === undefined) continue;
    const v = (i[k] ?? "").trim().slice(0, n);
    if (k === "reply_to" && v && !MAIL.test(v)) throw new SenderError("invalid");
    o[k === "footer_address" ? "address" : k] = v || null;
  }
  return o;
}
// 워크스페이스 공통 값(send_sender)의 네 항목은 맨 처음 만든 보내는 사람의 칸이다. 그 사람을 저장할 때 들어온 칸만 같은 값으로 맞춘다(null 이면 지운다)
async function isFirst(wsId: string, id: string) {
  const rows = must(await db().from("send_senders").select("id").eq("workspace_id", wsId).order("created_at", { ascending: true })) as { id: string }[];
  return rows[0]?.id === id;
}
async function shareFoot(wsId: string, foot: Record<string, string | null>) {
  if (!Object.keys(foot).length) return;
  const w = must(await db().from("workspaces").select("send_sender").eq("id", wsId).maybeSingle()) as { send_sender: Record<string, unknown> | null } | null;
  const s = { ...(w?.send_sender ?? {}) };
  for (const [k, v] of Object.entries(foot)) if (v) s[k] = v; else delete s[k];
  must(await db().from("workspaces").update({ send_sender: s }).eq("id", wsId).select("id"));
}
const LOCAL = /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/;
async function check(wsId: string, i: SenderInput, selfId?: string) {
  if (i.channel === "sms") throw new SenderError("sms_unavailable"); // 문자 발신은 발송사 확정 전까지 막는다
  const local = i.local_part.trim().toLowerCase(), name = i.name.trim();
  const sites = [...new Set(i.sites)];
  if (!name || !LOCAL.test(local) || !sites.length) throw new SenderError("invalid");
  const d = must(await db().from("send_mail_domains").select("id,status,domain").eq("workspace_id", wsId).eq("id", i.domain_id).maybeSingle()) as { id: string; status: string; domain: string } | null;
  if (!d || d.status !== "verified") throw new SenderError("domain_required");
  // 다른 워크스페이스의 사이트는 쓰기 전에 거절한다. DB 외래키는 update 가 옛 연결을 지운 뒤에야 막는다
  const mine = must(await db().from("widgets").select("id").eq("workspace_id", wsId).in("id", sites)) as { id: string }[];
  if (mine.length !== sites.length) throw new SenderError("not_found");
  if (sites.length > 1) {
    await loadPlanTable();
    const w = must(await db().from("workspaces").select("plan,plan_override").eq("id", wsId).maybeSingle()) as { plan: string; plan_override: unknown } | null;
    if (!hasFeature(w, "send_senders")) throw new SenderError("forbidden");
  }
  const taken = must(await db().from("send_sender_sites").select("widget_id,sender_id").eq("workspace_id", wsId).in("widget_id", sites)) as { widget_id: string; sender_id: string }[];
  if (taken.some((t) => t.sender_id !== selfId)) throw new SenderError("site_taken");
  return { name, local, sites, domain: d.domain, foot: footCols(i) };
}

async function load(wsId: string, rows: Raw[]): Promise<SenderRow[]> {
  if (!rows.length) return [];
  const links = must(await db().from("send_sender_sites").select("widget_id,sender_id").eq("workspace_id", wsId)) as { widget_id: string; sender_id: string }[];
  const doms = must(await db().from("send_mail_domains").select("id,domain").eq("workspace_id", wsId)) as { id: string; domain: string }[];
  return rows.map(({ address: fa, ...r }) => ({ ...r, reply_to: r.reply_to ?? null, company: r.company ?? null, footer_address: fa ?? null, contact: r.contact ?? null, sites: links.filter((l) => l.sender_id === r.id).map((l) => l.widget_id), address: doms.find((d) => d.id === r.domain_id) ? `${r.local_part}@${doms.find((d) => d.id === r.domain_id)!.domain}` : null }));
}

export async function listSenders(wsId: string): Promise<SenderRow[]> {
  const rows = must(await db().from("send_senders").select("*").eq("workspace_id", wsId).order("created_at", { ascending: true })) as Raw[];
  if (rows.length) return load(wsId, rows);
  // 옛 코어 호환 폴백: 새 보내는 사람이 없으면 workspaces.send_sender 와 send_from_local 로 한 건을 만들어 보여 준다(저장하지 않는다).
  const w = must(await db().from("workspaces").select("send_sender,send_from_local,send_domain_id").eq("id", wsId).maybeSingle()) as { send_sender: { name?: string } | null; send_from_local: string | null; send_domain_id: string | null } | null;
  if (!w?.send_domain_id) return [];
  const d = must(await db().from("send_mail_domains").select("domain").eq("id", w.send_domain_id).maybeSingle()) as { domain: string } | null;
  const local = w.send_from_local || "noreply";
  return [{ id: "legacy", workspace_id: wsId, name: w.send_sender?.name ?? "", local_part: local, domain_id: w.send_domain_id, sites: [], address: d ? `${local}@${d.domain}` : null, reply_to: null, company: null, footer_address: null, contact: null, legacy: true }];
}

async function setSites(wsId: string, id: string, sites: string[]) {
  must(await db().from("send_sender_sites").delete().eq("sender_id", id).select("widget_id"));
  must(await db().from("send_sender_sites").insert(sites.map((widget_id) => ({ widget_id, workspace_id: wsId, sender_id: id }))).select("widget_id"));
}

export async function createSender(wsId: string, i: SenderInput): Promise<SenderRow> {
  const c = await check(wsId, i);
  const r = must(await db().from("send_senders").insert({ workspace_id: wsId, name: c.name, local_part: c.local, domain_id: i.domain_id, ...c.foot }).select("*").maybeSingle()) as Raw;
  try { await setSites(wsId, r.id, c.sites); } catch (e) { await db().from("send_senders").delete().eq("id", r.id); throw e; }
  if (await isFirst(wsId, r.id)) await shareFoot(wsId, c.foot);
  return (await load(wsId, [r]))[0];
}

export async function updateSender(wsId: string, id: string, i: SenderInput): Promise<SenderRow> {
  const cur = must(await db().from("send_senders").select("id").eq("workspace_id", wsId).eq("id", id).maybeSingle());
  if (!cur) throw new SenderError("not_found");
  const c = await check(wsId, i, id);
  const r = must(await db().from("send_senders").update({ name: c.name, local_part: c.local, domain_id: i.domain_id, ...c.foot }).eq("id", id).select("*").maybeSingle()) as Raw;
  await setSites(wsId, id, c.sites);
  if (await isFirst(wsId, id)) await shareFoot(wsId, c.foot);
  return (await load(wsId, [r]))[0];
}

// 맨 처음 사람을 지우면 공통 값 가운데 그 사람의 칸과 같은 값도 지운다. 다른 값은 남는다
export async function deleteSender(wsId: string, id: string): Promise<void> {
  const first = (await isFirst(wsId, id)) ? (must(await db().from("send_senders").select("*").eq("workspace_id", wsId).eq("id", id).maybeSingle()) as Raw) : null;
  must(await db().from("send_senders").delete().eq("workspace_id", wsId).eq("id", id).select("id"));
  if (!first) return;
  const w = must(await db().from("workspaces").select("send_sender").eq("id", wsId).maybeSingle()) as { send_sender: Record<string, unknown> | null } | null;
  const same = (["reply_to", "company", "address", "contact"] as const).filter((k) => first[k] && w?.send_sender?.[k] === first[k]);
  await shareFoot(wsId, Object.fromEntries(same.map((k) => [k, null])));
}
