import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import type { Attachment } from "./attachments";

// attachments 버킷은 비공개다. 경로는 <워크스페이스>/<대화>/<uuid>-<안전한 파일 이름>이고, 화면에는 서명 주소(10분)로만 내려간다.
export const ATTACHMENT_TTL_SEC = 600;

// 경로 구분자, 제어 문자, 점으로 시작하는 이름을 걸러 한 조각의 안전한 이름으로 만든다(확장자는 남긴다).
export function safeFileName(name: string): string {
  const base = name.normalize("NFC").split(/[\\/]/).pop() ?? "";
  const s = base.replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/^\.+/, "").slice(-100);
  return s || "file";
}

export const attachmentPath = (ws: string, conversation: string, name: string) =>
  `${ws}/${conversation}/${randomUUID()}-${safeFileName(name)}`;

const PATH_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}-[\p{L}\p{N}._-]+$/iu;
// 워크스페이스 안의 경로인지 확인한다. 다른 워크스페이스 경로나 ../ 는 거부한다.
export const attachmentPathOk = (path: string, ws: string) => path.startsWith(`${ws}/`) && PATH_RE.test(path) && !path.includes("..");

export async function signAttachmentUrl(path: string): Promise<string | null> {
  const r = await db().storage.from("attachments").createSignedUrl(path, ATTACHMENT_TTL_SEC);
  return r.data?.signedUrl ?? null;
}

// 클라이언트가 보낸 첨부 목록을 걸러 image, file 만 남긴다. 경로가 이 워크스페이스 밖이면 거부(null)한다. 한 메시지 10개까지.
export function clientAttachments(raw: unknown, ws: string): Attachment[] | null {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 10) return null;
  const out: Attachment[] = [];
  for (const x of raw as Record<string, unknown>[]) {
    if (!x || (x.type !== "image" && x.type !== "file")) return null;
    const { path, name, size, mime } = x;
    if (typeof path !== "string" || !attachmentPathOk(path, ws) || typeof name !== "string" || !name || typeof size !== "number" || typeof mime !== "string") return null;
    const base = { path, name: name.slice(0, 200), size, mime: mime.slice(0, 100) };
    if (x.type === "file") out.push({ type: "file", ...base });
    else out.push({ type: "image", ...base, ...(typeof x.width === "number" && typeof x.height === "number" ? { width: x.width, height: x.height } : {}) });
  }
  return out;
}
