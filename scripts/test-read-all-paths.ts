// 발송, 동의, 삭제 경로가 1,000줄을 넘는 조회를 끝까지 읽는지 시험한다. 한 번에 1000줄만 주는 가짜 PostgREST 서버(메모리)에 실제 코드를 붙인다. DB 불필요.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-read-all-paths.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

type Row = Record<string, unknown>;
const N = 1100;
const many = (f: (i: number, id: string) => Row) => Array.from({ length: N }, (_, i) => f(i, String(i).padStart(5, "0")));
const at = "2026-03-10T00:00:00.000Z";
const T: Record<string, Row[]> = {
  consent_items: [{ id: "item", workspace_id: "w", name: "광고", template_key: null, widget_id: "site" }],
  consents: many((_, id) => ({ workspace_id: "w", contact_id: id, item_id: "item", status: "granted", text_id: "t1" })),
  contacts: many((_, id) => ({ id, workspace_id: "w", name: id, merged_into: null, send_mail_off_at: null })),
  contact_identities: many((_, id) => ({ workspace_id: "w", contact_id: id, kind: "email", value: `${id}@a.test`, verified_at: at, bounced_at: null })),
  sends: many((i, id) => ({
    id, workspace_id: "w", deleted_at: null, status: "sent", recipient_count: 2, scheduled_at: at, sent_at: at,
    links: i ? {} : { "https://a.test/log": { hash: "abc", link_id: "L1" } },
  })),
  send_recipients: many((_, id) => ({ id, send_id: "00000", status: "sent", opened_at: at, clicked_at: null, replied_at: null, bounced_at: null, unsub_at: null })),
  send_clicks: many((i, id) => ({ id: i, send_id: "00000", url: "https://b.test/ses", recipient_id: id })),
  link_clicks: many((_, id) => ({ id, link_id: "L1", contact_id: id, device: "mobile", at })),
  messages: many((_, id) => ({ id, conversation_id: "conv" })),
};

const test = (v: string, x: unknown): boolean => {
  if (v.startsWith("not.")) return !test(v.slice(4), x);
  const [op, ...rest] = v.split("."); const val = rest.join(".");
  if (op === "is") return x == null;
  if (op === "eq") return String(x) === val;
  if (op === "neq") return String(x) !== val;
  if (op === "gte") return x != null && String(x) >= val;
  if (op === "lt") return x != null && String(x) < val;
  if (op === "in") return val.slice(1, -1).split(",").map((s) => s.replace(/"/g, "")).includes(String(x));
  throw new Error("op " + v);
};

const deletedContacts: string[] = [];
let workspaceDeletes = 0;
const problems: string[] = [];
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x"); const t = u.pathname.split("/").pop()!;
  let body = "";
  req.on("data", (d) => { body += d; });
  req.on("end", () => {
    res.setHeader("content-type", "application/json");
    if (u.pathname.includes("/storage/")) return res.end("[]");
    if (u.pathname.includes("/rpc/")) {
      if (t === "emit_event" && JSON.parse(body).p_type === "contact.deleted") deletedContacts.push(JSON.parse(body).p_agg_id);
      return res.end(t === "payment_retention_archive" ? "0" : "null");
    }
    // 워크스페이스 삭제는 첫 번째만 외래 키에 막혀, 고객을 먼저 지우는 길로 간다
    if (req.method === "DELETE" && t === "workspaces" && !workspaceDeletes++) { res.statusCode = 409; return res.end(JSON.stringify({ code: "23503", message: "fk" })); }
    const get = req.method === "GET" || req.method === "HEAD";
    let hit = T[t] ?? [];
    if (hit.length) for (const [k, v] of u.searchParams) if (!["select", "order", "offset", "limit"].includes(k)) hit = hit.filter((r) => test(v, r[k]));
    if (!get) { res.setHeader("content-range", "*/0"); return res.end("[]"); }
    res.setHeader("content-range", `0-0/${hit.length}`);
    const keys = u.searchParams.get("order")?.split(",").map((s) => s.split(".")[0]) ?? [];
    const off = Number(u.searchParams.get("offset") ?? 0);
    if (hit.length > 1000 && req.method === "GET") {
      // 나눠 읽는 조회는 정렬 열만으로 줄 순서가 하나로 정해져야 한다
      if (!keys.length || new Set(hit.map((r) => keys.map((k) => r[k]).join("|"))).size !== hit.length) problems.push(`${t}: 정렬 열 [${keys}]`);
    }
    res.end(JSON.stringify(hit.slice(off, off + Math.min(1000, Number(u.searchParams.get("limit") ?? 1000)))));
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { consenterItems, monthUsed, reportOf } = await import("../src/lib/send-data");
const { consentFilterOptions } = await import("../src/lib/crm-data");
const { idsIn, deleteWorkspaceData } = await import("../src/lib/privacy");

const people = await consenterItems("w", "item");
assert.equal(people.length, N, "변경 알림 대상");
assert.equal(new Set(people.map((p) => p.contact_id)).size, N);
assert.equal(people.find((p) => p.contact_id === "01099")?.text_id, "t1");

assert.equal(await monthUsed("w", new Date(at)), N * 2, "월 발송 수 합계");

const r = (await reportOf("w", "00000"))!;
assert.equal(r.opened, N, "열람 수");
assert.equal(r.hours[0], N, "시간별 열람");
assert.equal(r.links.find((l) => l.url === "https://b.test/ses")?.recipients, N, "SES 클릭 통계");
const log = r.links.find((l) => l.link_id === "L1")!;
assert.deepEqual([log.recipients, log.clicks], [N, N], "링크 클릭 로그 통계");

const opts = await consentFilterOptions({ workspace: { id: "w" } } as never);
assert.equal(opts[0].granted, N, "동의 항목 옆 건수");

assert.equal((await idsIn("messages", "conversation_id", ["conv"])).length, N, "idsIn");

const log0 = console.log; console.log = () => {}; // 삭제 이벤트 로그 1,100줄을 가린다
await deleteWorkspaceData("w", null);
console.log = log0;
assert.equal(new Set(deletedContacts).size, N, "워크스페이스 삭제의 고객 목록");
assert.equal(workspaceDeletes, 2);

assert.deepEqual(problems, []);
console.log("ok test-read-all-paths");
srv.close();
