import { db, must } from "@/lib/db";
import { lookupToken, throttle } from "@/lib/mcp/auth";
import { canSiteMcp, convInScope, mcpCtx, T } from "@/lib/mcp/guard";
import { sendTyping } from "@/lib/mcp/conversations";
import { ReplyError, sendOperatorMessage } from "@/lib/reply";
import { storedAttachments } from "@/lib/attachment-storage";
import { ATTACHMENT_LIMITS, UploadError } from "@/lib/attachment-rules";
import type { Attachment } from "@/lib/attachments";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";

// 메시지 보내기 API. MCP reply 와 같은 토큰, 같은 검증(권한 conversation.reply, 사이트 범위), 같은 저장 경로(sendOperatorMessage)를 쓴다.
// 오류 본문은 { error, message }. 토큰별 레이트 리밋은 throttle(분당 60, 하루 1만, 넘으면 429).
// ponytail: 클라이언트 재시도 중복 방지(Idempotency-Key)는 없다. 필요해지면 client_key 열을 쓴다
const fail = (status: number, error: string, message: string) => Response.json({ error, message }, { status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function POST_(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  const t = bearer ? await lookupToken(bearer) : null;
  if (!t) return fail(401, "unauthorized", "Missing or invalid API token. Send it as Authorization: Bearer <token>.");
  const limited = await throttle(t, req);
  if (limited) return limited;
  if (!t.keys.has("conversation.reply")) return fail(403, "forbidden", "This token lacks the conversation.reply permission.");
  if ((await mcpCtx(t)).workspace.locked_at) return fail(403, "workspace_locked", T("mcp.error.workspaceLocked"));

  const { id } = await params;
  let b: Record<string, unknown> | null = null;
  try { b = await req.json(); } catch { /* 아래에서 400 */ }
  if (!b || typeof b !== "object" || Array.isArray(b)) return fail(400, "bad_request", "Body must be a JSON object { body, ai, attachments? }.");
  if (typeof b.ai !== "boolean") return fail(400, "bad_request", "ai is required and must be a boolean: true if an AI wrote the reply, false if you are sending a person's words.");
  if (b.body !== undefined && (typeof b.body !== "string" || b.body.length > 8000)) return fail(400, "bad_request", "body must be a string of at most 8000 characters.");
  const raw = b.attachments ?? [];
  if (!Array.isArray(raw) || raw.length > ATTACHMENT_LIMITS.maxPerMessage || raw.some((x) => !x || typeof (x as { path?: unknown }).path !== "string" || (x as { path: string }).path.length > 400))
    return fail(400, "bad_request", `attachments must be an array of at most ${ATTACHMENT_LIMITS.maxPerMessage} items like { path, name? }.`);
  if (!UUID.test(id)) return fail(404, "not_found", "Conversation not found.");

  let c: Record<string, unknown> | null;
  try { c = await convInScope(t, id, "id,widget_id,contact_id"); } catch (e) { return fail(403, "locked", (e as Error).message); }
  if (!c) return fail(404, "not_found", "Conversation not found.");
  if (!(await canSiteMcp(t, "conversation.reply", c.widget_id as string | null))) return fail(403, "forbidden", "This token cannot reply on this site.");

  let files: Attachment[] = [];
  try {
    if (raw.length) files = await storedAttachments(t.workspaceId, id, raw as { path: string; name?: string }[]);
    const sent = await sendOperatorMessage({
      workspaceId: t.workspaceId, conversationId: id, widgetId: c.widget_id as string | null, accountId: t.accountId,
      text: (b.body as string | undefined) ?? "", attachments: files, ai: b.ai, via: "api", token: { id: t.apiTokenId, name: t.apiTokenName },
    });
    await sendTyping(t, id, c.contact_id as string, false);
    const m = must(await db().from("messages").select("id,conversation_id,body,attachments,ai,via,created_at").eq("id", sent.message_id).single());
    return Response.json(m, { status: 201 });
  } catch (e) {
    if (e instanceof UploadError) return fail(400, e.code, T(`mcp.attachment.${e.code}`));
    if (e instanceof ReplyError) return fail(400, "empty_body", "body or attachments is required.");
    throw e;
  }
}

export const POST = logged("api", POST_);