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

  // 옛 머리글과 새 템플릿, 내보내기 머리글은 모두 회원 번호 열로 읽는다
  const { readImport, isParseError, templateCsv, colLabel, IMPORT_COLS, toCsv } = await import("../src/lib/import-csv");
  const col = (kind: "contacts" | "conversations", text: string) => { const r = readImport(kind, text); assert.ok(!isParseError(r), text); return r.cols.external_id; };
  for (const h of ["외부 ID", "External ID"]) assert.equal(col("contacts", `이름,${h}\r\nx,m-1\r\n`), 1, h);
  for (const h of ["고객 외부 ID", "Customer external ID"]) assert.equal(col("conversations", `대화 번호,${h},보낸 사람,보낸 시각,내용\r\n1,m-1,고객,2026-01-01 10:00,hi\r\n`), 1, h);
  // 옛 템플릿에 "회원 번호" 추가 필드가 있거나, 별칭 열(id)이 앞에 있어도 옛 머리글 열이 갖는다
  assert.equal(col("contacts", "이름,외부 ID,회원 번호\r\nx,m-1,f\r\n"), 1);
  assert.equal(col("contacts", "id,외부 ID\r\nx,m-1\r\n"), 1);
  for (const l of ["ko", "en"] as const) {
    for (const kind of ["contacts", "conversations"] as const) {
      const head = templateCsv(kind, l).split("\r\n")[0];
      assert.equal(col(kind, `${templateCsv(kind, l)}a,b,c,m-1,e,f,g,h,i\r\n`), head.split(",").indexOf(colLabel(kind, "external_id", l)), `template ${kind} ${l}`);
    }
    // 내보내기(privacy.ts)의 머리글도 colLabel 이다
    assert.equal(col("contacts", toCsv([IMPORT_COLS.contacts.map((c) => colLabel("contacts", c, l)), ["a", "", "", "m-1", ""]])), 3, `export ${l}`);
  }
  assert.equal(colLabel("contacts", "external_id", "ko"), "회원 번호");
  assert.equal(colLabel("contacts", "external_id", "en"), "Member number");
  console.log("ok member-id headers");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
