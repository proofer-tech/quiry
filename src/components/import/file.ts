// 가져오기 창이 올리기 전에 하는 일. 서버도 다시 확인한다(여기서 거르는 것은 서버가 이유를 알 수 없는 것과 보내 볼 필요가 없는 것)
const MAX_BYTES = 10 * 1024 * 1024; // import-csv.ts 의 IMPORT_LIMITS.bytes. 그 파일은 사전 전체를 가져와 브라우저에 싣지 않는다

export type FileProblem = "format" | "xlsx" | "tooLarge" | "empty";

export async function fileProblem(file: File): Promise<FileProblem | null> {
  if (/\.(xlsx?|xlsm|numbers)$/i.test(file.name)) return "xlsx";
  if (!/\.(csv|txt)$/i.test(file.name)) return "format";
  if (file.size === 0) return "empty";
  if (file.size > MAX_BYTES) return "tooLarge";
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) return "xlsx"; // 이름만 .csv 로 바꾼 xlsx(zip)
  return head.includes(0) ? "format" : null;
}

// 올릴 본문. 서버리스 본문 한도(4.5MB)를 넘지 않게 압축하고, 압축했으면 x-gzip: 1 헤더를 붙인다
export async function gzip(buf: ArrayBuffer): Promise<{ body: BodyInit; gz: boolean }> {
  if (typeof CompressionStream === "undefined") return { body: buf, gz: false };
  const s = new Blob([buf]).stream().pipeThrough(new CompressionStream("gzip"));
  return { body: await new Response(s).arrayBuffer(), gz: true };
}
