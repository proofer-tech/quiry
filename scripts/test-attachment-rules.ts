// 첨부 규칙 시험. 실행: npx -y tsx scripts/test-attachment-rules.ts
import assert from "node:assert/strict";
import { ATTACHMENT_LIMITS, UploadError, checkCount, checkFile, safeFileName, attachmentPathOk } from "../src/lib/attachment-rules";

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]);
const gif = new TextEncoder().encode("GIF89a....");
const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
const pdf = new TextEncoder().encode("%PDF-1.7");
const exe = new TextEncoder().encode("MZ\x90\0");
const sh = new TextEncoder().encode("#!/bin/sh\n");
const code = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof UploadError ? `${e.status} ${e.code}` : "other"; } return "ok"; };

// 형식: 확장자가 아니라 내용
assert.deepEqual(checkFile(png, 100, "a.txt"), { type: "image", mime: "image/png" });
assert.equal(checkFile(jpg, 1, "a").mime, "image/jpeg");
assert.equal(checkFile(gif, 1, "a").mime, "image/gif");
assert.equal(checkFile(webp, 1, "a").mime, "image/webp");
assert.deepEqual(checkFile(pdf, 100, "a.pdf"), { type: "file", mime: "application/octet-stream" });
assert.equal(checkFile(pdf, 100, "fake.png").type, "file"); // 확장자만 이미지
assert.equal(code(() => checkFile(exe, 10, "cute.png")), "415 unsupported_type"); // 이름을 속여도 내용으로 막는다
assert.equal(code(() => checkFile(sh, 10, "a.txt")), "415 unsupported_type");
assert.equal(code(() => checkFile(pdf, 10, "run.bat")), "415 unsupported_type");
assert.equal(code(() => checkFile(pdf, 10, "x.JS")), "415 unsupported_type");
// 크기
assert.equal(code(() => checkFile(png, ATTACHMENT_LIMITS.maxBytes + 1, "a.png")), "413 file_too_large");
assert.equal(code(() => checkFile(png, ATTACHMENT_LIMITS.maxBytes, "a.png")), "ok");
assert.equal(code(() => checkFile(png, 0, "a.png")), "400 bad_request");
// 개수
assert.equal(code(() => checkCount(5)), "ok");
assert.equal(code(() => checkCount(6)), "400 too_many_files");
assert.equal(code(() => checkCount(0)), "400 bad_request");
// 경로
assert.equal(safeFileName("../../etc/passwd"), "passwd");
const u = "11111111-1111-1111-1111-111111111111", c = "22222222-2222-2222-2222-222222222222";
assert.ok(attachmentPathOk(`${u}/${c}/${u}-a.png`, u));
assert.ok(!attachmentPathOk(`${u}/${c}/${u}-a.png`, c)); // 다른 워크스페이스
assert.ok(!attachmentPathOk(`${u}/${c}/../${u}-a.png`, u));
console.log("ok");

// 삭제: 워크스페이스/대화/파일 두 겹 폴더를 메모리 저장소로 흉내 내 접두어 아래가 모두 지워짐을 보인다
import { removeTree } from "../src/lib/attachment-rules";
const files = new Set([`${u}/${c}/a.png`, `${u}/${c}/b.pdf`, `${u}/33333333-3333-3333-3333-333333333333/c.png`, `other/${c}/keep.png`]);
const store = {
  list: async (f: string) => {
    const seen = new Map<string, string | null>();
    for (const p of files) if (p.startsWith(f + "/")) { const [h, ...r] = p.slice(f.length + 1).split("/"); seen.set(h, r.length ? null : "id"); }
    return [...seen].map(([name, id]) => ({ name, id }));
  },
  remove: async (ps: string[]) => { ps.forEach((p) => files.delete(p)); },
};
assert.equal(await removeTree(store, `${u}/${c}`), 2); // 대화 하나
assert.equal(files.size, 2);
assert.equal(await removeTree(store, u), 1); // 워크스페이스 전체
assert.deepEqual([...files], [`other/${c}/keep.png`]); // 다른 접두어는 그대로
console.log("ok delete");
