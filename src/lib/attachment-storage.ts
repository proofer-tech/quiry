import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import type { Attachment } from "./attachments";
import { ATTACHMENT_LIMITS, UploadError, checkCount, checkFile, safeFileName, attachmentPathOk } from "./attachment-rules";
export { safeFileName, attachmentPathOk };

// 저장 키는 ASCII 만 받는다(Supabase storage 가 한글 키를 거부한다). 사람이 읽는 이름은 첨부의 name 에 따로 남는다.
// attachments 버킷은 비공개다. 경로는 <워크스페이스>/<대화>/<uuid>-<안전한 파일 이름>이고, 화면에는 서명 주소(10분)로만 내려간다.
export const ATTACHMENT_TTL_SEC = 600;

export const attachmentPath = (ws: string, conversation: string, name: string) =>
  `${ws}/${conversation}/${randomUUID()}-${safeFileName(name).replace(/[^A-Za-z0-9._-]+/g, "_")}`;

// 썸네일은 Supabase 이미지 변환(서명 주소에 transform)으로 만든다. 서버에 이미지 라이브러리를 더하지 않고, 캐시는 CDN 이 맡는다.
// ponytail: 이미지 변환은 Supabase Pro 이상 기능이다. 쓸 수 없으면 원본 주소로 돌려준다.
export const THUMB = { width: 320, height: 320, resize: "cover" } as const;
export async function signAttachmentUrl(path: string, thumb = false): Promise<string | null> {
  const r = await db().storage.from("attachments").createSignedUrl(path, ATTACHMENT_TTL_SEC, thumb ? { transform: THUMB } : undefined);
  if (thumb && !r.data?.signedUrl) return signAttachmentUrl(path);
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

// 저장 없이 형식과 크기만 확인해 이름과 종류만 있는 임시 목록을 만든다(body 평문을 먼저 만들 때 쓴다). 틀린 파일이면 UploadError 를 던진다.
export async function draftAttachments(files: File[]): Promise<Attachment[]> {
  checkCount(files.length);
  return Promise.all(files.map(async (f) => {
    const { type, mime } = checkFile(new Uint8Array(await f.slice(0, 16).arrayBuffer()), f.size, f.name);
    return { type, path: "", name: safeFileName(f.name), size: f.size, mime } as Attachment;
  }));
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
    if (r.error) throw new Error(`upload_failed: ${r.error.message}`);
    out.push({ type, path, name: safeFileName(f.name), size: f.size, mime } as Attachment);
  }
  return out;
}

// 읽기용 서명 주소: 그 대화의 경로만 발급한다
export async function signForConversation(ws: string, conversation: string, path: unknown, thumb = false): Promise<string> {
  if (typeof path !== "string" || !attachmentPathOk(path, ws) || path.split("/")[1] !== conversation) throw new UploadError(400, "bad_request");
  const url = await signAttachmentUrl(path, thumb);
  if (!url) throw new UploadError(404, "not_found");
  return url;
}

// 서명 업로드 주소(MCP upload_attachment)로 먼저 올라온 파일을 보낼 때 다시 확인한다. 올리는 쪽은 형식과 크기를 속일 수 있어서
// 저장된 내용을 받아 storeAttachments 와 같은 checkFile 로 가리고, 거절이면 그 파일을 지운다. 경로는 그 대화 아래만 받는다.
export async function storedAttachments(ws: string, conversation: string, items: { path: string; name?: string }[]): Promise<Attachment[]> {
  checkCount(items.length);
  const out: Attachment[] = [];
  for (const { path, name } of items) {
    if (!attachmentPathOk(path, ws) || path.split("/")[1] !== conversation) throw new UploadError(400, "bad_request");
    const r = await db().storage.from("attachments").download(path);
    if (r.error || !r.data) throw new UploadError(404, "not_found");
    const buf = new Uint8Array(await r.data.arrayBuffer());
    const shown = safeFileName(name || path.split("/")[2].slice(37));
    let c;
    try { c = checkFile(buf.subarray(0, 16), buf.length, shown); } catch (e) { await db().storage.from("attachments").remove([path]); throw e; }
    // 올리는 쪽이 정한 Content-Type(예: text/html)으로 읽기 주소가 나가지 않게, 가린 형식으로 다시 저장한다
    const u = await db().storage.from("attachments").update(path, buf, { contentType: c.mime, upsert: true });
    if (u.error) throw new Error(`upload_failed: ${u.error.message}`);
    out.push({ type: c.type, path, name: shown, size: buf.length, mime: c.mime } as Attachment);
  }
  return out;
}

// 서명 업로드 주소(2시간). 올린 뒤 storedAttachments 가 확인하기 전에는 메시지에 붙지 않는다
export async function signedUploadUrl(ws: string, conversation: string, name: string) {
  const path = attachmentPath(ws, conversation, name);
  const r = await db().storage.from("attachments").createSignedUploadUrl(path);
  if (r.error || !r.data) throw new Error(`upload_failed: ${r.error?.message}`);
  return { path, upload_url: r.data.signedUrl };
}
