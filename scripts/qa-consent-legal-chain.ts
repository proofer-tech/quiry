// 로컬 QA DB 에서 이어서 확인한다: 동의 -> 처리 결과 통지 -> 수신 거부 링크 -> 철회 통지(메일을 끈 고객) -> 고객 목록 '재확인 필요'.
// 20270102100000 을 적용한 로컬 DB 에만 붙는다(DB_URL, SUPABASE_URL 이 127.0.0.1). 발송은 가짜라 SES 를 부르지 않는다.
// 실행: SUPABASE_URL=... SUPABASE_SECRET_KEY=... NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/qa-consent-legal-chain.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

if (!/^http:\/\/127\.0\.0\.1:/.test(process.env.SUPABASE_URL ?? "")) throw new Error("로컬 SUPABASE_URL 만 씁니다");
process.env.PUBLIC_BASE_URL = "https://quiry.me";

(async () => {
  const { db, must, rpc } = await import("../src/lib/db");
  const { noticeWorkspace } = await import("../src/lib/consent-result-job");
  const { dispatchSend, termTenant } = await import("../src/lib/send-data");
  const { consentDue } = await import("../src/lib/consent-due");
  const { contactsPage } = await import("../src/lib/crm-data");
  const { loadPlanTable } = await import("../src/lib/plan-load");
  termTenant.ensure = async () => "qa";
  await loadPlanTable();

  const ws = randomUUID();
  const settings = { services: { send: true, term: true }, term: { auto_notice: { on: true, by: "qa", at: new Date(Date.now() - 86400_000).toISOString() }, result_when: "now" } };
  must(await db().from("workspaces").insert({ id: ws, slug: `qa-f16-${ws.slice(0, 8)}`, name: "법정 안내 검수", plan: "partner", settings }));
  try {
    const site = (must(await db().from("widgets").insert({ workspace_id: ws, key: `f16${ws.slice(0, 8)}`, name: "qa", allowed_origins: [] }).select("id").single()) as { id: string }).id;
    await rpc("cmd_consent", { p_ws: ws, p_actor: null, p_action: "item_seed", p_args: { site_id: site } });
    const items = must(await db().from("consent_items").select("id,template_key").eq("workspace_id", ws)) as { id: string; template_key: string }[];
    const ad = ["marketing_email", "marketing_sms", "night_ad"].map((k) => items.find((i) => i.template_key === k)!.id);
    const contact = async (name: string, email: string | null) => {
      const id = (must(await db().from("contacts").insert({ workspace_id: ws, name, draft: false }).select("id").single()) as { id: string }).id;
      if (email) must(await db().from("contact_identities").insert({ workspace_id: ws, contact_id: id, kind: "email", value: email }));
      for (const item_id of ad) await rpc("cmd_consent", { p_ws: ws, p_actor: null, p_action: "grant", p_args: { contact_id: id, item_id, source: "form" } });
      return id;
    };
    const withMail = await contact("메일 있음", `f16-${ws.slice(0, 8)}@example.com`), noMail = await contact("메일 없음", null);
    const W = { id: ws, plan: "partner", plan_override: null, settings, workspace_app_packs: [] } as never;
    const mails: { subject: string; text: string }[] = [];
    const flush = async () => {
      for (const s of must(await db().from("sends").select("id").eq("workspace_id", ws).eq("group_kind", "result")) as { id: string }[])
        await dispatchSend(s.id, async (m: { subject: string; text?: string }) => { mails.push({ subject: m.subject, text: m.text ?? "" }); return { id: `qa-${mails.length}` }; }, async () => {});
    };

    const first = await noticeWorkspace(W, new Date());
    await flush();
    assert.equal(first.sent, 3, "세 항목의 동의 통지 기록");
    assert.equal(mails.length, 1, "한 통");
    assert.match(mails[0].text, /문자 광고/);
    console.log("PASS 동의 통지 1통(메일, 문자, 야간)");

    const rec = (must(await db().from("send_recipients").select("id").eq("workspace_id", ws).eq("contact_id", withMail).single()) as { id: string }).id;
    await rpc("cmd_send_unsub", { p_recipient: rec, p_off: true });
    const st = must(await db().from("consents").select("status").eq("workspace_id", ws).eq("contact_id", withMail)) as { status: string }[];
    assert.ok(st.length === 3 && st.every((x) => x.status === "withdrawn"), "수신 거부 링크가 세 동의를 철회");
    assert.ok((must(await db().from("contacts").select("send_mail_off_at").eq("id", withMail).single()) as { send_mail_off_at: string | null }).send_mail_off_at);
    console.log("PASS 수신 거부 링크: 세 동의 철회, 메일 끔");

    // 24시간 상한을 지난 것으로 만든 뒤 다음 실행
    must(await db().from("consent_notices").update({ created_at: new Date(Date.now() - 2 * 86400_000).toISOString() }).eq("workspace_id", ws));
    await noticeWorkspace(W, new Date());
    await flush();
    assert.equal(mails.length, 2, "메일을 끈 고객에게 철회 통지가 나간다");
    assert.match(mails[1].text, /철회를 처리했습니다/);
    assert.doesNotMatch(mails[1].text, /철회할 수 있습니다/);
    console.log(`PASS 철회 통지 발송: ${mails[1].subject}`);

    assert.ok((await consentDue(ws, [ad[0]])).get(`${noMail}:${ad[0]}`)?.result, "메일 없는 고객은 직접 챙길 대상");
    const ctx = { account: { id: randomUUID() }, locale: "ko", workspace: { id: ws, settings }, permissions: new Set(["contact.read", "contact.pii.read"]), isOwner: true, can: (k: string) => ["contact.read", "contact.pii.read"].includes(k) } as never;
    const page = await contactsPage(ctx, { consent: { item: ad[0], channels: [], statuses: ["reconfirm"] } } as never);
    assert.deepEqual(page.rows.map((r) => r.id), [noMail]);
    assert.equal(page.consentCounts.reconfirm, 1);
    console.log("PASS 고객 목록과 MCP 가 쓰는 contactsPage 의 '재확인 필요'에 메일 없는 고객이 나온다");

    // MCP: 개인정보 동의 항목의 게시, 미리보기 결과는 새 동의가 필요하다고 답하고, 이용약관 같은 항목은 아니다
    const owner = (must(await db().from("accounts").select("id").limit(1).single()) as { id: string }).id;
    must(await db().from("workspaces").update({ owner_account_id: owner }).eq("id", ws));
    const { registerConsent } = await import("../src/lib/mcp/consent");
    type H = (a: unknown, ctx: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
    const tools: Record<string, H> = {};
    registerConsent({ registerTool: (n: string, _c: unknown, h: H) => { tools[n] = h; } } as never);
    const extra = { http: { authInfo: { extra: { tok: { tokenId: "t", apiTokenId: "t", apiTokenName: "qa", workspaceId: ws, accountId: owner, keys: new Set(["term.read", "term.write"]) } } } } };
    const call = async (n: string, a: unknown) => { const r = await tools[n](a, extra); assert.ok(!r.isError, r.content[0].text); return JSON.parse(r.content[0].text) as { reconsent_required?: boolean }; };
    const effective = new Date(Date.now() + 60 * 86400_000).toISOString().slice(0, 10);
    for (const key of ["privacy", null]) {
      const item = key ? items.find((i) => i.template_key === key)!.id : (await rpc<{ id: string }>("cmd_consent", { p_ws: ws, p_actor: null, p_action: "item_create", p_args: { site_id: site, name: "이용약관" } })).id;
      const text = (await rpc<{ id: string }>("cmd_consent", { p_ws: ws, p_actor: null, p_action: "text_create", p_args: { item_id: item, effective_on: effective, body: "qa" } })).id;
      const pub = await call("publish_consent_text", { text_id: text, deploy_note: "qa", agreed: true, notify: "consenters" });
      const pre = await call("preview_consent_notice", { text_id: text });
      assert.deepEqual([pub.reconsent_required === true, pre.reconsent_required === true], [!!key, !!key]);
    }
    console.log("PASS MCP 게시, 미리보기: 개인정보 항목만 새 동의 필요");
  } finally {
    must(await db().from("workspaces").delete().eq("id", ws));
  }
})().catch((e) => { console.error(e); process.exit(1); });
