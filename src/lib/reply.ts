import "server-only";
import { db, must, rpc } from "./db";
import { agentSubject } from "./site-view";
import { customerView } from "./agent-display";
import { loadSite } from "./notify/core";
import { attachmentSummary, type Attachment } from "./attachments";
import type { Locale } from "./i18n";
import { linkAttachments } from "./og";
import { signAvatarUrl } from "./avatar-sign";
import type { AvatarFields } from "./avatar";

// 운영자 답장을 저장하는 공용 경로. 콘솔 send, quiry 앱, MCP reply, 메시지 보내기 API 가 모두 여기를 거쳐 sender_view 를 계산한다.
export type SenderView = { name: string; avatar: string | null; bg: string | null; letter: string | null };
export type Via = "console" | "app" | "api" | "mcp";

// 이 순간 고객에게 보일 이름과 사진. 메시지에 저장해 두고 이후 설정이 바뀌어도 지난 메시지는 이 값으로 그린다(avatar 는 서명 전 주소).
export async function senderViewOf(workspaceId: string, widgetId: string | null, accountId: string, ai?: { tokenName: string | null }): Promise<SenderView> {
  const [ws, site, acc] = await Promise.all([
    db().from("workspaces").select("name,theme,settings").eq("id", workspaceId).single(),
    loadSite(widgetId),
    db().from("accounts").select("name,avatar_url,avatar_animal,avatar_color").eq("id", accountId).maybeSingle(),
  ]);
  const w = must(ws) as { name: string; theme: unknown; settings: Record<string, unknown> | null };
  const real = ai ? { name: ai.tokenName } : (must(acc) as ({ name: string | null } & AvatarFields) | null);
  return customerView(agentSubject(w, site), real, undefined, !!ai);
}

export class ReplyError extends Error { constructor(public code: "empty_body") { super(code); } }

export type SendInput = {
  workspaceId: string; conversationId: string; widgetId: string | null; accountId: string;
  text: string; attachments: Attachment[]; kind?: "message" | "note";
  ai?: boolean; locale?: Locale; via: Via; token?: { id: string; name: string | null } | null;
};

// 본문 만들기부터 저장까지. 첨부만 보내면 body 는 첨부 요약 평문, 고객 답장에는 첫 링크 미리보기를 붙인다.
export async function sendOperatorMessage(o: SendInput): Promise<{ conversation_id: string; message_id: string }> {
  const kind = o.kind ?? "message", text = o.text.trim();
  const body = text || (o.attachments.length ? attachmentSummary(o.attachments, o.locale) : "");
  if (!body) throw new ReplyError("empty_body");
  const atts = kind === "note" ? o.attachments : [...(await linkAttachments(text)), ...o.attachments];
  const ai = kind === "message" && !!o.ai;
  const view = kind === "message" ? await senderViewOf(o.workspaceId, o.widgetId, o.accountId, ai ? { tokenName: o.token?.name ?? null } : undefined) : null;
  return rpc("cmd_operator_send", {
    p_account: o.accountId, p_conversation: o.conversationId, p_body: body, p_kind: kind, p_attachments: atts,
    p_ai: ai, p_via: o.via, p_sender_view: view, p_token_id: o.token?.id ?? null, p_token_name: o.token?.name ?? null,
  });
}

// 저장해 둔 sender_view 를 화면에 내릴 모양으로(사진 주소만 서명). 값이 없으면(옛 메시지) null 이라 부르는 쪽이 지금 값으로 계산한다
export async function signedView(v: unknown): Promise<SenderView | null> {
  const x = v as Partial<SenderView> | null;
  if (!x || typeof x.name !== "string") return null;
  return { name: x.name, avatar: await signAvatarUrl(x.avatar ?? null), bg: x.bg ?? null, letter: x.letter ?? null };
}
