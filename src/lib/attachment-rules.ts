// 첨부 올리기 규칙(순수 함수라 서버 밖에서도 시험한다). 형식은 확장자가 아니라 파일 내용(매직 바이트)으로 가린다.
// 확정값이 바뀌면 이 상수만 고친다.
export const ATTACHMENT_LIMITS = {
  maxPerMessage: 5,
  maxBytes: 10 * 1024 * 1024,
} as const;

export class UploadError extends Error {
  constructor(public status: number, public code: "bad_request" | "not_found" | "too_many_files" | "file_too_large" | "unsupported_type") { super(code); }
}

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((x, i) => b[at + i] === x);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

// 허용하는 이미지: jpg, png, webp, gif
export function sniffImage(b: Uint8Array): { mime: string } | null {
  if (starts(b, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg" };
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png" };
  if (starts(b, ascii("GIF87a")) || starts(b, ascii("GIF89a"))) return { mime: "image/gif" };
  if (starts(b, ascii("RIFF")) && starts(b, ascii("WEBP"), 8)) return { mime: "image/webp" };
  return null;
}

// 실행 파일: PE(MZ), ELF, Mach-O(단일과 universal), 셔뱅 스크립트
export function isExecutableContent(b: Uint8Array): boolean {
  return starts(b, ascii("MZ")) || starts(b, [0x7f, 0x45, 0x4c, 0x46]) || starts(b, ascii("#!"))
    || [[0xfe, 0xed, 0xfa, 0xce], [0xfe, 0xed, 0xfa, 0xcf], [0xce, 0xfa, 0xed, 0xfe], [0xcf, 0xfa, 0xed, 0xfe], [0xca, 0xfe, 0xba, 0xbe]].some((s) => starts(b, s));
}
// 스크립트는 매직 바이트가 없어 확장자도 함께 막는다
const BLOCKED_EXT = new Set(["exe", "bat", "cmd", "com", "msi", "scr", "dll", "sh", "bash", "zsh", "js", "mjs", "cjs", "vbs", "vbe", "wsf", "ps1", "jar", "app", "apk", "pif", "lnk", "hta", "cpl"]);
export const isBlockedName = (name: string) => BLOCKED_EXT.has((name.split(".").pop() ?? "").toLowerCase());

export type Checked = { type: "image" | "file"; mime: string };

// 파일 하나를 확인한다. 이미지로 위장한 비이미지는 그냥 파일로 받되, 어떤 경우에도 브라우저가 해석하지 않는 형식(octet-stream)으로 저장한다.
export function checkFile(head: Uint8Array, size: number, name: string): Checked {
  if (size <= 0) throw new UploadError(400, "bad_request");
  if (size > ATTACHMENT_LIMITS.maxBytes) throw new UploadError(413, "file_too_large");
  const img = sniffImage(head);
  if (img) return { type: "image", mime: img.mime };
  if (isExecutableContent(head) || isBlockedName(name)) throw new UploadError(415, "unsupported_type");
  return { type: "file", mime: "application/octet-stream" };
}

export function checkCount(n: number) {
  if (n < 1) throw new UploadError(400, "bad_request");
  if (n > ATTACHMENT_LIMITS.maxPerMessage) throw new UploadError(400, "too_many_files");
}

// 경로 구분자, 제어 문자, 점으로 시작하는 이름을 걸러 한 조각의 안전한 이름으로 만든다(확장자는 남긴다).
export function safeFileName(name: string): string {
  const base = name.normalize("NFC").split(/[\\/]/).pop() ?? "";
  const s = base.replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/^\.+/, "").slice(-100);
  return s || "file";
}

const PATH_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}-[\p{L}\p{N}._-]+$/iu;
// 워크스페이스 안의 경로인지 확인한다. 다른 워크스페이스 경로나 ../ 는 거부한다.
export const attachmentPathOk = (path: string, ws: string) => path.startsWith(`${ws}/`) && PATH_RE.test(path) && !path.includes("..");


// 저장소 접두어 아래를 재귀로 지운다(<ws>/<conv>/<파일> 은 폴더가 두 겹이라 한 번 list 로 모자란다). 지운 파일 수를 돌려준다.
export type Store = {
  list: (folder: string) => Promise<{ name: string; id: string | null }[]>;
  remove: (paths: string[]) => Promise<void>;
};
export async function removeTree(store: Store, folder: string): Promise<number> {
  let n = 0;
  for (;;) {
    const entries = await store.list(folder);
    if (!entries.length) return n;
    const files = entries.filter((e) => e.id);
    if (files.length) { await store.remove(files.map((f) => `${folder}/${f.name}`)); n += files.length; }
    for (const d of entries.filter((e) => !e.id)) n += await removeTree(store, `${folder}/${d.name}`);
    // 폴더만 남았으면 하위를 비운 것이므로 끝낸다(빈 폴더는 list 에서 사라진다)
    if (!files.length) return n;
  }
}
