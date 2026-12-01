// 조각 내보내기 시험: 시험 워크스페이스를 만들어 조각 순차 받기, 순서와 진행 중 거절, 같은 커서 재요청, 하루 1회, 만료,
// Partner zip 스트림과 순차 이어 받기가 같은 내용인지 본다. 끝나면 시험 워크스페이스를 지운다.
// 실행(로컬 QA DB, README "로컬 QA DB"): SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=<로컬 secret> npx -y tsx --conditions=react-server scripts/test-export-chunks.ts
// 운영 DB 에는 돌리지 않는다(URL 이 로컬이 아니면 중단).
import assert from "node:assert/strict";
import { crc32 as zcrc } from "node:zlib";
import { db, must } from "../src/lib/db";
import { deleteWorkspaceData, EXPORT_CHUNK_ROWS, exportChunk, exportZipStream, getExport, recentExport, startExport } from "../src/lib/privacy";
import { crc32, zipWriter } from "../src/lib/zip";

if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(process.env.SUPABASE_URL ?? "")) throw new Error("local SUPABASE_URL only");
const WS = "33333333-3333-4333-8333-333333333333", actor = { type: "operator", id: null };
const N = EXPORT_CHUNK_ROWS.contacts + 500;
// 고객이 많으면 cascade 삭제가 statement timeout 에 걸려 100개씩(주소 길이 한도) 먼저 지운다
async function cleanup() {
  for (;;) {
    const ids = (must(await db().from("contacts").select("id").eq("workspace_id", WS).limit(100)) as { id: string }[]).map((r) => r.id);
    if (!ids.length) break;
    must(await db().from("contacts").delete().in("id", ids).select("id"));
  }
  await deleteWorkspaceData(WS, null); // 첨부 폴더도 같이 지운다
}
await cleanup();
must(await db().from("workspaces").insert({ id: WS, slug: "export-chunks-test", name: "Export test", plan: "partner" }).select("id"));
for (let i = 0; i < N; i += 1000) {
  // created_at 을 50개씩 같게 넣어 keyset 의 id 비교(같은 시각)를 시험한다
  const rows = Array.from({ length: Math.min(1000, N - i) }, (_, k) => ({ workspace_id: WS, name: `c${i + k}`, created_at: new Date(Date.UTC(2026, 10, 1) + Math.floor((i + k) / 50) * 1000).toISOString() }));
  must(await db().from("contacts").insert(rows).select("id"));
}
const c0 = (must(await db().from("contacts").select("id").eq("workspace_id", WS).limit(1)) as { id: string }[])[0].id;
const conv = (must(await db().from("conversations").insert({ workspace_id: WS, contact_id: c0 }).select("id").single()) as { id: string }).id;
const path = `${WS}/${conv}/${crypto.randomUUID()}-a.txt`;
assert.ok(!(await db().storage.from("attachments").upload(path, new Blob(["hello"]))).error);
must(await db().from("messages").insert([
  { workspace_id: WS, conversation_id: conv, sender_type: "contact", body: "hi", attachments: [] },
  { workspace_id: WS, conversation_id: conv, sender_type: "contact", body: "", attachments: [{ type: "file", path, name: "a.txt", size: 5, mime: "text/plain" }] },
]).select("id"));

try {
  assert.equal(await recentExport(WS), null);
  const exp = await startExport(WS, actor, "chunks");
  assert.equal(exp.chunks, 4, "contacts 2 + conversations 1 + messages 1");
  const o = await exportChunk(WS, exp, 2, actor, { sequential: true });
  assert.ok(!o.ok && o.error === "order", "조각 1 전에 조각 2 거절");
  const ids = new Set<string>(); let first: unknown[] = [], n = 1;
  for (;; n++) {
    const r = await exportChunk(WS, exp, n, actor, { sequential: true });
    assert.ok(r.ok, `chunk ${n}`);
    if (n === 1) first = r.rows.map((x) => x.id);
    if (r.key === "contacts") r.rows.forEach((x) => ids.add(String(x.id)));
    if (r.done) break;
  }
  assert.equal(n, 4); assert.equal(ids.size, N, "고객 빠짐, 겹침 없음");
  const again = await exportChunk(WS, exp, 1, actor, { sequential: true });
  assert.ok(again.ok && JSON.stringify(again.rows.map((x) => x.id)) === JSON.stringify(first), "같은 커서로 다시 받으면 같은 행");
  await db().rpc("emit_event", { p_ws: WS, p_type: "workspace.export_chunk_started", p_agg_type: "export", p_agg_id: exp.id, p_actor: actor, p_payload: { n: 1 } });
  const busy = await exportChunk(WS, exp, 1, actor, { sequential: true });
  assert.ok(!busy.ok && busy.error === "busy", "진행 중이면 거절");
  assert.equal((await recentExport(WS))?.id, exp.id, "24시간 안 두 번째 시작은 같은 내보내기");
  assert.equal(await getExport(WS, "../x"), null);
  const old = await exportChunk(WS, { ...exp, startedAt: new Date(Date.now() - 86_400_001).toISOString() }, 1, actor, { sequential: true });
  assert.ok(!old.ok && old.error === "expired", "24시간 지나면 거절");

  // Partner: zip 스트림과 순차 이어 받기(같은 내보내기)로 만든 zip 의 export.json 행과 파일이 같다
  const pe = await startExport(WS, actor, "stream");
  const head = { workspace: { slug: "export-chunks-test", name: "Export test" }, exported_at: pe.cutoff };
  const buf = Buffer.from(await new Response(exportZipStream(WS, pe, head, actor)).arrayBuffer());
  const entries = readZip(buf);
  const data: Record<string, unknown[]> = { contacts: [], identities: [], conversations: [], messages: [] };
  for (let k = 1; ; k++) { const r = await exportChunk(WS, pe, k, actor, { sequential: false }); assert.ok(r.ok); data[r.key].push(...r.rows); if (r.done) break; }
  const streamed = JSON.parse(entries.get("export.json")!.toString());
  for (const k of Object.keys(data)) assert.deepEqual(streamed[k], data[k], `export.json ${k}`);
  const att = (data.messages as { attachments: { zip_path?: string }[] }[]).flatMap((m) => m.attachments).find((a) => a.zip_path)!;
  assert.equal(entries.get(att.zip_path!)?.toString(), "hello", "첨부 원본이 zip 안 경로에 있다");
  const z = zipWriter(), b = new TextEncoder().encode("abc");
  assert.equal(crc32(b), zcrc(b));
  assert.equal(readZip(Buffer.concat([z.begin("x"), z.data(b), z.end(), z.finish()])).get("x")?.toString(), "abc");
  console.log("ok");
} finally {
  await cleanup();
}

// 중앙 디렉터리를 읽어 이름 -> 내용. 저장 방식(무압축)만 다루고 CRC 를 zlib 로 확인한다
function readZip(buf: Buffer): Map<string, Buffer> {
  const eocd = buf.length - 22;
  assert.equal(buf.readUInt32LE(eocd), 0x06054b50, "EOCD");
  const out = new Map<string, Buffer>();
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < buf.readUInt16LE(eocd + 10); i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const crc = buf.readUInt32LE(p + 16), size = buf.readUInt32LE(p + 24), nl = buf.readUInt16LE(p + 28), off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nl).toString();
    const body = buf.subarray(off + 30 + buf.readUInt16LE(off + 26), off + 30 + buf.readUInt16LE(off + 26) + size);
    assert.equal(zcrc(body), crc, `crc ${name}`);
    out.set(name, Buffer.from(body));
    p += 46 + nl;
  }
  return out;
}
