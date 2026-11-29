import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import type { Attachment } from "./attachments";
import { ATTACHMENT_LIMITS, UploadError, checkCount, checkFile, safeFileName, attachmentPathOk } from "./attachment-rules";
export { safeFileName, attachmentPathOk };

// attachments 버킷은 비공개다. 경로는 <워크스페이스>/<대화>/<uuid>-<안전한 파일 이름>이고, 화면에는 서명 주소(10분)로만 내려간다.
export const ATTACHMENT_TTL_SEC = 600;

export const attachmentPath = (ws: string, conversation: string, name: string) =>
  `${ws}/${conversation}/${randomUUID()}-${safeFileName(name)}`;

export async function signAttachmentUrl(path: string): Promise<string | null> {
  const r = await db().storage.from("attachments").createSignedUrl(path, ATTACHMENT_TTL_SEC);
  return r.data?.signedUrl ?? null;
}

// 클라이언트가 보낸 첨부 목록을 걸러 image, file 만 남긴다. 경로가 이 워크스페이스 밖이면 거부(null)한다. 한 메시지 5개까지(ATTACHMENT_LIMITS).
export function clientAttachments(raw: unknown, ws: string): Attachment[] | null {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > ATTACHMENT_LIMITS.maxPerMessage) return null;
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
// 요청 본문 읽기: multipart(파일 올리기)면 필드와 파일로, 아니면 JSON 으로 읽는다. 큰 본문은 읽기 전에 거절한다.
export async function readBody(req: Request): Promise<{ b: Record<string, unknown>; files: File[] }> {
  if (!(req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) return { b: ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>, files: [] };
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > ATTACHMENT_LIMITS.maxBytes * ATTACHMENT_LIMITS.maxPerMessage + 1_000_000) throw new UploadError(413, "file_too_large");
  const form = await req.formData().catch(() => null);
  if (!form) throw new UploadError(400, "bad_request");
  const b: Record<string, unknown> = {}, files: File[] = [];
  for (const [k, v] of form.entries()) { if (typeof v === "string") b[k] = v; else files.push(v); }
  return { b, files };
}

// 검증을 모두 통과한 뒤에만 저장한다(하나라도 거절이면 아무것도 올리지 않는다). 호출자가 대화 접근 권한을 이미 확인했어야 한다.
export async function storeAttachments(ws: string, conversation: string, files: File[]): Promise<Attachment[]> {
  checkCount(files.length);
  const checked = await Promise.all(files.map(async (f) => {
    const buf = new Uint8Array(await f.arrayBuffer());
    return { f, buf, ...checkFile(buf.subarray(0, 16), f.size, f.name) };
  }));
  const out: Attachment[] = [];
  for (const { f, buf, type, mime } of checked) {
    const path = attachmentPath(ws, conversation, f.name);
    const r = await db().storage.from("attachments").upload(path, buf, { contentType: mime, upsert: false });
    if (r.error) throw new Error("upload_failed");
    out.push({ type, path, name: safeFileName(f.name), size: f.size, mime } as Attachment);
  }
  return out;
}

// 읽기용 서명 주소: 그 대화의 경로만 발급한다
export async function signForConversation(ws: string, conversation: string, path: unknown): Promise<string> {
  if (typeof path !== "string" || !attachmentPathOk(path, ws) || path.split("/")[1] !== conversation) throw new UploadError(400, "bad_request");
  const url = await signAttachmentUrl(path);
  if (!url) throw new UploadError(404, "not_found");
  return url;
}
