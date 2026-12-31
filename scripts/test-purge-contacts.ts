// 문의 고객 연락처 파기 시험. 가짜 PostgREST 서버(메모리)에 실제 privacy.ts 의 runPurge 를 붙인다. DB 불필요.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-purge-contacts.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { checkSeed, schemaError, split } from "./purge-schema";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const OLD = ago(1096), NEW = ago(10);

// 남겨야 하는 고객: 이름 -> 그 고객에게 더하는 근거
const KEEP: Record<string, (id: string) => void> = {
  recentConv: (id) => T.conversations.push(conv(`${id}-new`, id, NEW)),
  recentResp: (id) => T.form_responses.push(resp(`${id}-r`, id, null, NEW)),
  respOnOldConv: (id) => T.form_responses.push(resp(`${id}-r`, id, `${id}-c`, NEW)), // 대화와 함께 지워지는 최근 응답
  consents: (id) => T.consents.push({ contact_id: id }),
  consentEvents: (id) => T.consent_events.push({ contact_id: id }),
  mailOff: (id) => (contact(id).send_mail_off_at = OLD),
  smsOff: (id) => (contact(id).send_sms_off_at = OLD),
  recipient: (id) => T.send_recipients.push({ contact_id: id }),
  importId: (id) => (contact(id).import_id = "imp"),
  importChange: (id) => T.import_changes.push({ contact_id: id }),
  importLedger: (id) => T.import_contacts.push({ contact_id: id }),
  importedConv: (id) => (T.conversations.find((c) => c.id === `${id}-c`)!.import_id = "imp"),
  addedForSend: (id) => T.events.push({ id: seq++, workspace_id: "p", type: "contact.created", aggregate_id: id, payload: { via: "send" } }),
  account: (id) => T.customer_contacts.push({ contact_id: id }),
  migrated: (id) => (contact(id).source = "channeltalk"),
  mergedConsent: (id) => { person(`${id}-child`, "p", { merged_into: id }, false); T.consents.push({ contact_id: `${id}-child` }); },
};

let T: Record<string, Row[]>, seq = 1;
const contact = (id: string) => T.contacts.find((c) => c.id === id)!;
const conv = (id: string, contact_id: string, at: string, workspace_id = "p") => ({ id, workspace_id, contact_id, source: "quiry", import_id: null, last_message_at: at, created_at: at });
const resp = (id: string, contact_id: string, conversation_id: string | null, at: string) => ({ id, workspace_id: "p", contact_id, conversation_id, submitted_at: at, created_at: at });
function person(id: string, ws = "p", extra: Row = {}, talk = true, device = true) {
  T.contacts.push({ id, workspace_id: ws, merged_into: null, source: "quiry", import_id: null, send_mail_off_at: null, send_sms_off_at: null, deleted_at: null, name: `이름${id}`, memo: "memo", external_id: `ext-${id}`, ...extra });
  T.contact_identities.push({ id: `i-${id}`, contact_id: id, value: `${id}@example.com` });
  if (device) T.devices.push({ id: `d-${id}`, contact_id: id });
  if (talk) T.conversations.push(conv(`${id}-c`, id, OLD, ws));
}
const PURGE = ["plain", "merged", "merged-child", "deep", "deep-mid", "deep-leaf"];
function seed() {
  seq = 1;
  T = { workspaces: [{ id: "p", slug: "proofer" }, { id: "o", slug: "other" }] };
  for (const t of ["contacts", "contact_identities", "devices", "conversations", "messages", "form_responses", "events", "consents", "consent_events", "send_recipients", "import_changes", "import_contacts", "customer_contacts", "deletion_log"]) T[t] = [];
  person("plain");
  T.messages.push({ id: "m", conversation_id: "plain-c" });
  person("merged");
  person("merged-child", "p", { merged_into: "merged" }, false, false);
  person("deep");
  person("deep-mid", "p", { merged_into: "deep" }, false, false);
  person("deep-leaf", "p", { merged_into: "deep-mid" }, false, false);
  for (const [id, f] of Object.entries(KEEP)) { person(id); f(id); }
  person("elsewhere", "o");
  person("noEvidence", "p", {}, true, false); // 문의로 생겼다는 근거(기기)가 없다
  person("formOnly", "p", {}, false);
  T.form_responses.push(resp("formOnly-r", "formOnly", null, OLD));
  T.events.push({ id: seq++, workspace_id: "p", type: "conversation.opened", aggregate_id: "plain-c", payload: {} });
  checkSeed(T);
}

// ---- 가짜 PostgREST ----
const get = (r: Row, c: string) => (c.includes("->>") ? r[c.split("->>")[0]]?.[c.split("->>")[1]] : r[c]);
const cond = (r: Row, c: string, expr: string): boolean => {
  const [op, ...v] = expr.split("."); const val = v.join("."), x = get(r, c);
  if (op === "is") return x === null || x === undefined;
  if (op === "eq") return String(x) === val;
  if (op === "neq") return String(x) !== val;
  if (op === "lt") return x != null && String(x) < val;
  if (op === "gte") return x != null && String(x) >= val;
  if (op === "in") return val.slice(1, -1).split(",").map((s) => s.replace(/"/g, "")).includes(String(x));
  throw new Error("op " + expr);
};
const term = (t: string, r: Row): boolean => {
  if (t.startsWith("and(")) return split(t.slice(4, -1)).every((x) => term(x, r));
  const i = t.indexOf("."); return cond(r, t.slice(0, i), t.slice(i + 1));
};
const match = (u: URL, r: Row) => [...u.searchParams].every(([k, v]) => {
  if (["select", "limit", "order", "offset", "columns"].includes(k)) return true;
  if (k === "or") return split(v.slice(1, -1)).some((x) => term(x, r));
  return cond(r, k, v);
});

// 실패 주입: (메서드, 마지막 경로 조각, 본문) 이 맞으면 500. 오류 문구에는 개인정보를 흉내 낸 값을 넣어 새지 않는지 본다
let failOn: ((method: string, path: string, body: Row) => boolean) | null = null;
const srv = createServer((req, res) => {
  const u = new URL(req.url!, "http://x"); const t = u.pathname.split("/").pop()!;
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : {};
    res.setHeader("content-type", "application/json");
    if (failOn?.(req.method!, u.pathname, body)) { res.statusCode = 500; return res.end(JSON.stringify({ message: "boom 이름plain plain@example.com" })); }
    if (u.pathname.includes("/storage/")) return res.end("[]");
    if (u.pathname.includes("/rpc/")) {
      if (t === "emit_event") T.events.push({ id: seq++, workspace_id: body.p_ws, type: body.p_type, aggregate_id: body.p_agg_id, payload: body.p_payload });
      return res.end("0");
    }
    const bad = schemaError(u, raw ? body : null);
    if (bad) { res.statusCode = bad.status; return res.end(JSON.stringify(bad.body)); }
    const rows = T[t];
    if (!rows) return res.end("[]");
    if (req.method === "POST") { rows.push(...[body].flat()); return res.end(JSON.stringify([body].flat())); }
    const hit = rows.filter((r) => match(u, r));
    res.setHeader("content-range", `*/${hit.length}`);
    if (req.method === "DELETE") { T[t] = rows.filter((r) => !hit.includes(r)); return res.end("[]"); }
    if (req.method === "PATCH") { for (const r of hit) Object.assign(r, body); return res.end("[]"); }
    const from = Number(u.searchParams.get("offset") ?? 0);
    res.end(JSON.stringify(hit.slice(from, from + Number(u.searchParams.get("limit") ?? 1e9))));
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { runPurge } = await import("../src/lib/privacy");

const erased = (id: string) => { const c = contact(id); return !!c.deleted_at && c.name === null && c.memo === null && c.external_id === null && !T.contact_identities.some((i) => i.contact_id === id); };
const intact = (id: string) => { const c = contact(id); return !c.deleted_at && c.name === `이름${id}` && c.memo === "memo" && c.external_id === `ext-${id}` && T.contact_identities.some((i) => i.contact_id === id); };
const logged = () => T.deletion_log.at(-1)!.counts as Record<string, number>;
const noPii = (s: string) => assert.doesNotMatch(s, /이름|@|example/);
function checkFinal() {
  for (const id of PURGE) assert.ok(erased(id), `${id} 는 파기해야 한다`);
  const kept = T.contacts.map((c) => c.id as string).filter((id) => !PURGE.includes(id));
  for (const id of kept) assert.ok(intact(id), `${id} 는 남겨야 한다`);
  assert.equal(T.contacts.length, PURGE.length + kept.length); // 고객 행은 지우지 않는다
  assert.equal(T.events.filter((e) => e.type === "contact.purge_pending").length, 0);
  assert.equal(T.events.filter((e) => e.aggregate_id === "plain-c").length, 0); // 대화에 붙은 이벤트
}

// 1. 정상 실행, 두 번째 실행
seed();
let r = await runPurge();
assert.deepEqual(r.errors.filter((e) => /^(contact|stale)/.test(e)), []);
checkFinal();
assert.equal(logged().contacts_purged, 3);
assert.equal(logged().contacts_unjudged, 1);
noPii(JSON.stringify(T.deletion_log));
const before = JSON.stringify(T.contacts);
r = await runPurge();
assert.equal(logged().contacts_purged, undefined);
assert.equal(logged().contacts_unjudged, undefined);
assert.equal(logged().chat_conversations, undefined);
assert.equal(JSON.stringify(T.contacts), before);

// 2. 중간에 실패한 뒤 다시 실행
const fails: Record<string, NonNullable<typeof failOn>> = {
  "대화 파기의 첨부파일 삭제": (_m, p) => p.includes("/storage/"),
  "대화 파기의 대화 삭제": (m, p) => m === "DELETE" && p.endsWith("/conversations"),
  "contact.deleted 발행": (_m, p, b) => p.endsWith("/emit_event") && b.p_type === "contact.deleted",
  "contact.deleted 처리(기기 삭제)": (m, p) => m === "DELETE" && p.endsWith("/devices"),
  "contact_identities 삭제": (m, p) => m === "DELETE" && p.endsWith("/contact_identities"),
  "고객 행 비우기": (m, p) => m === "PATCH" && p.endsWith("/contacts"),
};
for (const [name, f] of Object.entries(fails)) {
  seed(); failOn = f;
  r = await runPurge();
  assert.ok(r.errors.length, `${name}: 실패가 오류로 남아야 한다`);
  noPii(r.errors.filter((e) => e.startsWith("contact ")).join());
  failOn = null;
  r = await runPurge();
  assert.deepEqual(r.errors.filter((e) => /^(contact|stale)/.test(e)), [], name);
  checkFinal();
  console.log("ok 재시도:", name);
}

// 3. 연락처 파기 단계(contact.deleted 처리)의 첨부파일 삭제 실패. 대화 파기 뒤에 옛 대화가 남아 있는 상황을 만든다
seed();
let added = false;
failOn = (m, p, b) => {
  if (!added && m === "GET" && p.endsWith("/events")) { added = true; T.conversations.push(conv("plain-late", "plain", OLD)); } // 예정 표시를 읽는 시점
  return p.includes("/storage/") && b.prefix?.endsWith("plain-late");
};
r = await runPurge();
assert.deepEqual(r.errors.filter((e) => e.startsWith("contact ")), ["contact plain: storage attachments"]);
assert.ok(intact("plain"));
failOn = null;
await runPurge();
checkFinal();

// 4. 예정 표시를 읽지 못하면 DB 오류 문구 없이 단계 이름만 남고, 다음 실행이 이어 받는다
seed();
failOn = (m, p) => m === "GET" && p.endsWith("/events");
r = await runPurge();
assert.deepEqual(r.errors.filter((e) => /^(contact|stale)/.test(e)), ["stale_contacts: error"]);
failOn = null;
await runPurge();
checkFinal();
console.log("ok");
srv.close();
