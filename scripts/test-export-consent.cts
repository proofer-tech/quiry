// 전체 내보내기의 동의 테이블 4종 시험: consent_items, consent_texts(원문 body 포함), consent_events, consents 가 각자의 정렬 키로 조각에 담긴다.
// DB 불필요(메모리 가짜 PostgREST). 접근 규칙(해지 뒤 30일 등)은 export 라우트의 auth 와 플랜 검사에 있고 이 변경에서 손대지 않는다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-export-consent.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";

const W = "w", T0 = "2026-12-01T00:00:00Z";
const tables: Record<string, Record<string, unknown>[]> = {
  contacts: [], contact_identities: [], conversations: [], messages: [], contact_tags: [], contact_field_defs: [],
  consent_items: [{ id: "i1", workspace_id: W, name: "이메일", created_at: T0 }],
  consent_texts: [{ id: "t1", workspace_id: W, item_id: "i1", body: "동의 원문 전체", body_sha256: "h", created_at: T0 }],
  consent_events: [{ id: 1, workspace_id: W, contact_id: "c", item_id: "i1", kind: "granted", occurred_at: T0, undone_at: T0 }, { id: 2, workspace_id: W, contact_id: "c", item_id: "i1", kind: "withdrawn", occurred_at: T0 }],
  consents: [{ workspace_id: W, contact_id: "c", item_id: "i1", status: "withdrawn", event_id: 2, updated_at: T0 }],
};
const seen: Record<string, URLSearchParams> = {};
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x"), t = u.pathname.split("/").pop()!;
  seen[t] = u.searchParams;
  res.setHeader("content-type", "application/json");
  if (req.method === "HEAD") { res.setHeader("content-range", `0-0/${(tables[t] ?? []).length}`); return res.end(); }
  res.end(JSON.stringify(tables[t] ?? []));
});

(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  const { EXPORT_TABLES, readExportChunk, countExportChunks } = await import("../src/lib/privacy");
  const keys = EXPORT_TABLES.map((x) => x[1]);
  for (const k of ["consent_items", "consent_texts", "consent_events", "consents"]) assert.ok(keys.includes(k as never), `${k} 포함`);
  // 커서를 따라 끝까지 읽어 표마다 행을 모은다
  const got: Record<string, Record<string, unknown>[]> = {};
  let cur: { t: number; after: [string, string] | null } | null = { t: 0, after: null };
  while (cur) { const c = await readExportChunk(W, "2026-12-16T00:00:00Z", cur); (got[c.key] ??= []).push(...c.rows); cur = c.next; }
  assert.equal(got.consent_items.length, 1);
  assert.equal(got.consent_texts[0].body, "동의 원문 전체", "consent_texts 에 원문이 있다");
  assert.equal(got.consent_events.length, 2, "이력은 모두");
  assert.equal(got.consent_events[0].undone_at, T0, "되돌린 시각이 내보내기에 들어간다");
  assert.equal(got.consents.length, 1);
  // 정렬 키: 이력은 occurred_at+id, 지금 상태는 updated_at+event_id, 나머지는 created_at+id
  assert.equal(seen.consent_events.get("order"), "occurred_at.asc,id.asc", "이력 정렬");
  assert.ok(seen.consent_events.has("occurred_at"), "이력 cutoff 는 occurred_at");
  assert.ok(seen.consents.has("updated_at") && seen.consents.get("order") === "updated_at.asc,event_id.asc", "상태는 updated_at, event_id");
  assert.ok(seen.consent_items.has("created_at"), "항목은 created_at");
  // 카운트는 같은 시각 열로 센다
  const n = await countExportChunks(W, "2026-12-16T00:00:00Z");
  assert.equal(n.rows.consent_events, 2); assert.equal(n.rows.consent_texts, 1);
  // 접근 규칙 파일(라우트)은 이 변경에서 바뀌지 않았고 해지 예외를 두지 않는다는 주석이 그대로다
  assert.ok(readFileSync("src/app/api/console/[ws]/export/route.ts", "utf8").includes("해지, 삭제 예약 예외는 없다"));
  console.log("ok export consent");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
