// 시험 발송은 활성 멤버에게만 간다(sendTest, MCP send_test). 로컬 QA DB + 가짜 deliver 라 메일은 나가지 않는다.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-members.cts
// DB 는 SUPABASE_URL 이 로컬이면 그 값을, 아니면 quiry-qa 컨테이너(54421)를 쓴다. 둘 다 없으면 건너뛴다(운영 DB 에는 붙지 않는다).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env.SUPABASE_URL ?? "")) {
  try {
    const env = execFileSync("docker", ["inspect", "supabase_storage_quiry-qa", "--format", "{{range .Config.Env}}{{println .}}{{end}}"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    process.env.SUPABASE_URL = "http://127.0.0.1:54421";
    process.env.SUPABASE_SECRET_KEY = /^SERVICE_KEY=(.+)$/m.exec(env)![1];
  } catch { console.log("SKIP test-send-members: 로컬 QA DB(quiry-qa)가 떠 있지 않다"); process.exit(0); }
}
process.env.SES_FROM_DOMAIN = "pub.example.com";
const { db, must } = require("../src/lib/db");
const { sendTest, createSend, getSend, SendError, PROVIDERS } = require("../src/lib/send-data");
const { registerSend } = require("../src/lib/mcp/send");

(async () => {
  const run = `tsm-${Date.now().toString(36)}`;
  const mail = (k: string) => `${run}-${k}@example.com`;
  const users: string[] = [], spaces: string[] = [];
  const account = async (k: string) => {
    const u = await db().auth.admin.createUser({ email: mail(k), email_confirm: true });
    if (u.error) throw u.error;
    users.push(u.data.user.id);
    must(await db().from("accounts").upsert({ id: u.data.user.id, email: k === "m1" ? mail(k).toUpperCase() : mail(k) }));
    return u.data.user.id as string;
  };
  const workspace = async (slug: string, members: [string, string][]) => {
    const w = must(await db().from("workspaces").insert({ slug, name: "send test", settings: { services: { send: true } } }).select("id").single()).id as string;
    spaces.push(w);
    if (members.length) must(await db().from("memberships").insert(members.map(([account_id, status]) => ({ workspace_id: w, account_id, status }))));
    return w;
  };
  try {
    const active = ["m1", "m2", "m3", "m4", "m5", "m6", "m7"];
    const ids: [string, string][] = [];
    for (const k of active) ids.push([await account(k), "active"]);
    ids.push([await account("suspended"), "suspended"], [await account("withdrawn"), "withdrawn"]);
    const ws = await workspace(run, ids);
    await workspace(`${run}-other`, [[await account("other"), "active"]]);
    must(await db().from("invitations").insert({ workspace_id: ws, email: mail("invited"), invited_by: users[0] }));
    must(await db().from("credit_buckets").insert({ workspace_id: ws, kind: "grant", amount: 100, remaining: 100 }));
    const credit = async () => ({
      ledger: must(await db().from("credit_ledger").select("*").eq("workspace_id", ws).order("id")),
      buckets: must(await db().from("credit_buckets").select("id,remaining").eq("workspace_id", ws).order("id")),
    });
    const before = await credit();
    const send = await createSend(ws, { type: "system" }, { subject: "시험", blocks: [{ type: "p", runs: [{ text: "본문" }] }] });
    const tested = async () => (await getSend(ws, send.id)).test_sent_at as string | null;

    const got: string[] = [], mails: { subject: string; text: string }[] = [];
    let failFor = new Set<string>();
    const deliver = async (m: { to: string }) => { if (failFor.has(m.to)) throw new Error("MessageRejected"); got.push(m.to); mails.push(m as never); return { id: "fake" }; };
    PROVIDERS.ses = deliver; // MCP 도구는 deliver 를 넘기지 않아 공급자를 바꿔 끼운다
    const tools: Record<string, { opts: { description: string; inputSchema: { safeParse: (v: unknown) => { success: boolean } } }; cb: (a: unknown, c: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }> }> = {};
    registerSend({ registerTool: (n: string, opts: never, cb: never) => { tools[n] = { opts, cb }; } });
    const ctx = { http: { authInfo: { extra: { tok: { tokenId: "t", apiTokenId: "t", apiTokenName: "t", workspaceId: ws, accountId: users[0], keys: new Set(["send.write"]) } } } } };
    const mcp = async (to: string[]) => JSON.parse((await tools.send_test.cb({ send_id: send.id, to }, ctx)).content[0].text);

    const bad: [string, string][] = [["초대만 받은 사람", mail("invited")], ["멈춘 멤버", mail("suspended")], ["탈퇴한 멤버", mail("withdrawn")], ["다른 워크스페이스 멤버", mail("other")], ["형식이 틀린 주소", "no-at-sign"], ["빈 문자열", " "]];
    for (const [name, addr] of bad) {
      await assert.rejects(sendTest(ws, send.id, [mail("m2"), addr], "ko", deliver), (e: unknown) => e instanceof SendError && (e as { code: string }).code === "not_member", name);
      assert.deepEqual(await mcp([mail("m2"), addr]), { error: "send_not_member" }, `MCP ${name}`);
      assert.equal(got.length, 0, `${name}: deliver 를 부르지 않는다`);
      console.log("PASS 거절:", name);
    }
    assert.equal(await tested(), null);

    failFor = new Set([mail("m2")]);
    await assert.rejects(sendTest(ws, send.id, [mail("m2")], "ko", deliver), /MessageRejected/);
    assert.equal(await tested(), null);
    console.log("PASS 한 통도 못 보내면 오류를 던지고 기록하지 않는다");

    assert.equal(await sendTest(ws, send.id, [mail("m1"), mail("m2"), mail("m3")], "ko", deliver), 2);
    assert.deepEqual(got.splice(0), [mail("m1"), mail("m3")]);
    assert.ok(await tested());
    console.log("PASS 한 명이 실패해도 나머지는 보내고, 보낸 수를 돌려주며 기록한다");
    failFor = new Set();

    assert.equal(await sendTest(ws, send.id, [mail("m1")], "ko", deliver), 1);
    assert.equal(await sendTest(ws, send.id, [` ${mail("m2").toUpperCase()} `, mail("m2")], "ko", deliver), 1);
    assert.deepEqual(got.splice(0), [mail("m1"), mail("m2")]);
    console.log("PASS 대소문자를 가리지 않고 같은 주소는 한 통");
    assert.equal(await sendTest(ws, send.id, active.map(mail), "ko", deliver), 7);
    assert.deepEqual(got.splice(0), active.map(mail));
    assert.deepEqual(await mcp(active.map(mail)), { sent: 7 });
    assert.equal(got.splice(0).length, 7);
    console.log("PASS 여섯 명 이상에게 모두 보낸다(함수, MCP)");

    const { inputSchema, description } = tools.send_test.opts;
    assert.ok(inputSchema.safeParse({ send_id: send.id, to: active.map(mail) }).success);
    assert.ok(!inputSchema.safeParse({ send_id: send.id, to: [] }).success);
    assert.ok(/active members/.test(description) && !description.includes("5"), description);
    console.log("PASS MCP 입력에 5개 상한이 없고 설명이 규칙과 맞다");

    // 치환자: 받는 주소가 고객이면 그 고객의 추가 필드까지 채운다(영어, 한국어 키 모두)
    const cid = must(await db().from("contacts").insert({ workspace_id: ws, name: "c" }).select("id").single()).id;
    must(await db().from("contact_identities").insert({ workspace_id: ws, contact_id: cid, kind: "email", value: mail("m1") }));
    const def = must(await db().from("contact_field_defs").insert({ workspace_id: ws, name: "회사", kind: "text", position: 0 }).select("id").single()).id;
    must(await db().from("contact_field_values").insert({ workspace_id: ws, contact_id: cid, field_id: def, value: "루프랩" }));
    const toks = "{email} {field.회사} {필드.회사}";
    const tpl = await createSend(ws, { type: "system" }, { subject: toks, blocks: [{ type: "p", runs: [{ text: toks }] }] });
    mails.length = 0;
    assert.equal(await sendTest(ws, tpl.id, [mail("m1")], "en", deliver), 1);
    const filled = `${mail("m1")} 루프랩 루프랩`;
    assert.ok(mails[0].subject.includes(filled) && mails[0].text.includes(filled), `${mails[0].subject} / ${mails[0].text}`);
    console.log("PASS 시험 발송의 제목과 본문에서 치환자가 값으로 바뀐다");

    assert.deepEqual(await credit(), before);
    console.log("PASS 크레딧 장부와 잔액이 그대로다");
  } finally {
    for (const id of spaces) await db().from("workspaces").delete().eq("id", id);
    for (const id of users) await db().auth.admin.deleteUser(id);
  }
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
