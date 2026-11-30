// 고객 앱 알림 시험: 구독 저장, 답장 푸시 발송, 사라진 구독 정리, 로그아웃 삭제. 시험 데이터는 test-cp 로 만들고 끝나면 지운다
// 실행: npx -y tsx --conditions=react-server --env-file=.env.local scripts/test-customer-push.ts
import assert from "node:assert/strict";
import { db, must, rpc } from "../src/lib/db";
import { dropPush, logout, savePush } from "../src/lib/customer";
import { pushReply } from "../src/lib/customer-push";

const EMAIL = "test-cp@quiry.invalid", OTHER = "test-cp-other@quiry.invalid";
const sub = (n: string) => ({ endpoint: `https://push.invalid/${n}`, keys: { p256dh: "BPk", auth: "au" } });
const count = async (ep: string) => ((must(await db().from("customer_push_subs").select("id").eq("endpoint", ep)) as unknown[]).length);

async function main() {
  const ws = must(await db().from("workspaces").select("id").eq("slug", "proofer").single()) as { id: string };
  const widget = must(await db().from("widgets").select("id,key,page_slug,show_in_app").eq("workspace_id", ws.id).eq("key", "proofer").single()) as { id: string; key: string; page_slug: string | null; show_in_app: boolean };
  const contact = must(await db().from("contacts").insert({ workspace_id: ws.id, name: "test-cp", source: "quiry", source_id: "test-cp-contact" }).select("id").single()) as { id: string };
  must(await db().from("contact_identities").insert({ workspace_id: ws.id, contact_id: contact.id, kind: "email", value: EMAIL }).select("id"));
  const device = must(await db().from("devices").insert({ workspace_id: ws.id, contact_id: contact.id, user_agent: "test-cp" }).select("id").single()) as { id: string };
  const first = await rpc<{ conversation_id: string }>("cmd_contact_send", { p_device: device.id, p_widget: widget.id, p_conversation: null, p_body: "[시험] 문의", p_spot: "test-cp", p_page_url: null });
  const conv = { id: first.conversation_id, contact_id: contact.id, widget_id: widget.id };
  const mk = async (email: string) => {
    const a = must(await db().from("customer_accounts").insert({}).select("id").single()) as { id: string };
    must(await db().from("customer_emails").insert({ account_id: a.id, email }).select("account_id"));
    const s = must(await db().from("customer_sessions").insert({ account_id: a.id, token_hash: `test-cp-${email}`, expires_at: new Date(Date.now() + 3600_000).toISOString() }).select("id").single()) as { id: string };
    return { id: s.id, accountId: a.id };
  };
  const mine = await mk(EMAIL), other = await mk(OTHER);
  const sent: { ep: string; url: string; tag: string }[] = [];
  let gone = false;
  const fake = async (s: { endpoint: string } | undefined, m: { url: string; tag: string }) => { sent.push({ ep: s!.endpoint, url: m.url, tag: m.tag }); return gone ? { status: "failed" as const, error: "subscription_gone" } : { status: "sent" as const }; };
  const was = widget.show_in_app;
  try {
    // 저장: 같은 endpoint 는 한 줄
    await savePush(mine, sub("a")); await savePush(mine, sub("a")); await savePush(other, sub("o"));
    assert.equal(await count(sub("a").endpoint), 1);
    // 발송: 연락처 이메일이 같은 계정의 구독으로만, 누르면 그 문의 화면
    assert.equal((await pushReply(conv, "답장", fake)).sent, 1);
    assert.deepEqual(sent, [{ ep: sub("a").endpoint, url: `/c/${widget.page_slug}/${conv.id}`, tag: conv.id }]);
    // 표시를 끈 사이트는 보내지 않는다
    await db().from("widgets").update({ show_in_app: false }).eq("id", widget.id);
    assert.equal((await pushReply(conv, "답장", fake)).sent, 0);
    await db().from("widgets").update({ show_in_app: was }).eq("id", widget.id);
    // 해지
    await savePush(mine, sub("b")); await dropPush(mine);
    assert.equal(await count(sub("b").endpoint), 0);
    await savePush(mine, sub("a")); // 다시 켠다
    // 사라진 구독(410)은 지운다
    gone = true; await pushReply(conv, "답장", fake);
    assert.equal(await count(sub("a").endpoint), 0);
    // 로그아웃: 이 세션의 구독이 같이 지워진다
    await savePush(mine, sub("c")); await logout(mine);
    assert.equal(await count(sub("c").endpoint), 0);
    assert.equal(await count(sub("o").endpoint), 1);
    console.log("PASS customer push");
  } finally {
    await db().from("widgets").update({ show_in_app: was }).eq("id", widget.id);
    for (const a of [mine, other]) await db().from("customer_accounts").delete().eq("id", a.accountId);
    await db().from("conversations").delete().eq("id", conv.id);
    await db().from("contacts").delete().eq("id", contact.id);
  }
}
main().then(() => process.exit(0), (e) => { console.error("FAIL", e); process.exit(1); });
