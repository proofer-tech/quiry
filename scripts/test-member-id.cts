// 회원 ID(external_id) 매칭 시험: 가져오기 계획이 같은 회원 ID를 같은 고객으로 잇고(기존 고객, 파일 안 중복), 회원 ID 머리글 별칭을 읽는다.
// DB 불필요(메모리 가짜 PostgREST). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-member-id.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const C1 = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const tables: Record<string, unknown[]> = {
  widgets: [], contact_field_defs: [], contact_tags: [], contact_tag_links: [], contact_field_values: [], contact_sites: [], contact_identities: [],
  contacts: [{ id: C1, name: "기존회원", memo: null, external_id: "m-100" }],
  workspaces: [{ id: "w", plan: "partner" }],
};
const srv = createServer((req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(tables[new URL(req.url!, "http://x").pathname.split("/").pop()!] ?? [])); });

(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  const { buildPlan, isFail } = await import("../src/lib/import");
  const csv = ["회원 ID,이름", "m-100,새이름", "m-200,신규", "m-200,신규 중복"].join("\r\n");
  const p = await buildPlan("w", "contacts", csv, "ko", "t.csv", "Asia/Seoul", {});
  assert.ok(!isFail(p));
  const ops = p.chunks.flat() as any[];
  const upd = ops.filter((o) => o.t === "c_same"), neu = ops.filter((o) => o.t === "c_new");
  assert.equal(upd.length, 1, "기존 회원 ID는 새 고객을 만들지 않고, 이름이 있으면 덮지 않는다");
  assert.equal(upd[0].id, C1);
  assert.equal(neu.length, 1, "파일 안에서 같은 회원 ID는 한 고객이다");
  assert.equal(neu[0].external_id, "m-200");
  console.log("ok member-id plan");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
