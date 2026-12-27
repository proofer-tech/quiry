import "server-only";
import { db, must } from "@/lib/db";
import { cleanBlocks, type Block, type Run } from "@/lib/send-blocks";
import { SendError } from "@/lib/send-data";

// 발송 템플릿(메일과 문자). 시스템 템플릿(처리 결과 통지, 재확인 안내, 문의 답변 알림)은 workspace_id 가 없는 잠긴 행이라 수정과 삭제를 SendError("system_locked")로 막는다.
// 저장 입력은 필드를 하나씩 골라 받는다: 받는 사람(audience), 보낼 때(scheduled_at), 받는 사람 파일은 들어와도 버려진다(D18).
// cmd_* 규칙은 대화, 메시지, 연락처 쓰기에 걸린 것이라 이 테이블은 workspace_id 로 범위를 묶은 직접 쓰기다.
export type TemplateRow = { id: string; workspace_id: string | null; channel: "mail" | "sms"; name: string; subject: string; blocks: Block[]; body: string; system: boolean; system_key: string | null; purpose: "general" | "ad" | null; site_key: string | null; used_count: number; created_by: string | null; updated_by: string | null; created_at: string; updated_at: string };
export type TemplateInput = { channel: "mail" | "sms"; name: string; subject?: string; blocks?: unknown; body?: string; purpose?: "general" | "ad" | null; site_key?: string | null };
const COLS = "id,workspace_id,channel,name,subject,blocks,body,system,system_key,purpose,site_key,used_count,created_by,updated_by,created_at,updated_at";

// 받는 사람 파일 열 치환자({파일.열}, {file.열})는 이름만 남긴다. 값이나 기본값이 붙어 와도 떼어 낸다. 쓴 언어(파일, file)는 바꾸지 않는다.
const FILE_TOKEN = /\{(파일|file)[.:]([^}|:\n]{1,40})[^}\n]*\}/g;
const nameOnly = (s: string) => s.replace(FILE_TOKEN, (_, p: string, n: string) => `{${p}.${n.trim()}}`);
const cleanRunsText = (r: Run): Run => ({ ...r, text: nameOnly(r.text) });
function scrub(blocks: Block[]): Block[] {
  return blocks.map((b) => ("runs" in b ? { ...b, runs: b.runs.map(cleanRunsText) } : "items" in b ? { ...b, items: b.items.map((it) => it.map(cleanRunsText)) } : b));
}

function clean(i: TemplateInput) {
  const name = typeof i.name === "string" ? i.name.trim().slice(0, 80) : "";
  if (!name || (i.channel !== "mail" && i.channel !== "sms")) throw new SendError("invalid");
  const subject = nameOnly(typeof i.subject === "string" ? i.subject.slice(0, 200) : "");
  const body = nameOnly(typeof i.body === "string" ? i.body.slice(0, 2000) : "");
  return { channel: i.channel, name, subject: i.channel === "mail" ? subject : "", blocks: i.channel === "mail" ? scrub(cleanBlocks(i.blocks)) : [], body: i.channel === "sms" ? body : "", purpose: i.channel === "mail" && (i.purpose === "ad" || i.purpose === "general") ? i.purpose : null, site_key: typeof i.site_key === "string" && i.site_key ? i.site_key.slice(0, 80) : null };
}

// 시스템 템플릿이 항상 앞, 그다음 만든 순서
export async function listTemplates(wsId: string, channel?: "mail" | "sms"): Promise<TemplateRow[]> {
  const SYS = ["consent_result", "consent_reconfirm", "inquiry_reply"];
  const sys = (must(await db().from("send_templates").select(COLS).eq("system", true)) as TemplateRow[]).sort((a, b) => SYS.indexOf(a.system_key ?? "") - SYS.indexOf(b.system_key ?? ""));
  const own = must(await db().from("send_templates").select(COLS).eq("workspace_id", wsId).order("created_at", { ascending: true })) as TemplateRow[];
  return [...sys, ...own].filter((t) => !channel || t.channel === channel);
}

async function own(wsId: string, id: string): Promise<TemplateRow> {
  const r = must(await db().from("send_templates").select(COLS).eq("id", id).maybeSingle()) as TemplateRow | null;
  if (!r || (r.workspace_id !== wsId && !r.system)) throw new SendError("not_found");
  if (r.system) throw new SendError("system_locked");
  return r;
}

export async function createTemplate(wsId: string, i: TemplateInput, by?: string | null): Promise<TemplateRow> {
  return must(await db().from("send_templates").insert({ workspace_id: wsId, created_by: by ?? null, updated_by: by ?? null, ...clean(i) }).select(COLS).maybeSingle()) as TemplateRow;
}

export async function updateTemplate(wsId: string, id: string, i: TemplateInput, by?: string | null): Promise<TemplateRow> {
  await own(wsId, id);
  return must(await db().from("send_templates").update({ ...clean(i), updated_by: by ?? null, updated_at: new Date().toISOString() }).eq("workspace_id", wsId).eq("id", id).select(COLS).maybeSingle()) as TemplateRow;
}

export async function deleteTemplate(wsId: string, id: string): Promise<void> {
  await own(wsId, id);
  must(await db().from("send_templates").delete().eq("workspace_id", wsId).eq("id", id).select("id"));
}

// 템플릿으로 새 메일을 시작하면 쓴 횟수를 하나 올린다. 동시에 두 번 눌러 하나가 빠질 수 있다.
// ponytail: 읽고 쓰기라 드물게 한 번 덜 센다. 정확히 세려면 rpc 로 증가시킨다.
export async function bumpTemplateUse(wsId: string, id: string): Promise<void> {
  const r = await own(wsId, id);
  must(await db().from("send_templates").update({ used_count: r.used_count + 1 }).eq("workspace_id", wsId).eq("id", id).select("id"));
}
