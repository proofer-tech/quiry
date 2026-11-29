import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "./db";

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
