// 로컬 QA DB 용: demo-haru 사이트의 동의 1건과 철회 1건을 만들고 처리 결과 통지 작업을 돌려 보낸 기록과 메일 본문을 찍는다. 받는 사람은 내부 테스트 주소만 쓴다.
// 실행: scripts/qa-local.sh 로 띄운 DB 에 붙여 NODE_OPTIONS=--conditions=react-server SUPABASE_URL=... SUPABASE_SECRET_KEY=... npx -y tsx scripts/qa-consent-result.ts
import { db, must, rpc } from "../src/lib/db";
import { noticeWorkspace } from "../src/lib/consent-result-job";
import { dispatchSend, loadSendWs } from "../src/lib/send-data";

const TO = "qa-haru@proofer.tech"; // 내부 테스트 주소
const slug = process.env.QA_WS || "proofer";
const w = must(await db().from("workspaces").select("id,plan,settings").eq("slug", slug).single()) as { id: string; plan: string; settings: Record<string, unknown> };
const turnOn = new Date(Date.now() - 3600_000).toISOString();
const settings = { ...w.settings, services: { ...(w.settings.services as object), send: true, term: true }, term: { auto_notice: { on: true, by: "qa", at: turnOn }, result_when: "now" } };
must(await db().from("workspaces").update({ plan: "partner", name: "하루 스튜디오", settings }).eq("id", w.id));
// 지난 시험 흔적을 치우고(로컬 DB 전용), 발송에 필요한 verified 도메인을 둔다
for (const t of ["consent_notices", "send_recipients"]) must(await db().from(t).delete().eq("workspace_id", w.id).select("id"));
must(await db().from("sends").delete().eq("workspace_id", w.id).eq("group_kind", "result").select("id"));
const dom = must(await db().from("send_mail_domains").upsert({ workspace_id: w.id, domain: "haru.proofer.tech", status: "verified", verified_at: new Date().toISOString() }, { onConflict: "id" }).select("id").single()) as { id: string };
must(await db().from("workspaces").update({ send_domain_id: dom.id }).eq("id", w.id));
const item = (must(await db().from("consent_items").select("id").eq("workspace_id", w.id).eq("template_key", "marketing_email").single()) as { id: string }).id;
const mk = async (name: string) => {
  const c = must(await db().from("contacts").insert({ workspace_id: w.id, name, draft: false }).select("id").single()) as { id: string };
  must(await db().from("contact_identities").insert({ workspace_id: w.id, contact_id: c.id, kind: "email", value: TO.replace("@", `+${c.id.slice(0, 4)}@`) }));
  return c.id;
};
const a = await mk("하루 손님 동의"), b = await mk("하루 손님 철회");
await rpc("cmd_consent", { p_ws: w.id, p_actor: null, p_action: "grant", p_args: { contact_id: a, item_id: item, source: "form" } });
await rpc("cmd_consent", { p_ws: w.id, p_actor: null, p_action: "grant", p_args: { contact_id: b, item_id: item, source: "form" } });
await rpc("cmd_consent", { p_ws: w.id, p_actor: null, p_action: "withdraw", p_args: { contact_id: b, item_id: item, source: "operator" } });
const later = () => new Date(Date.now() + 60_000); // 도커 DB 시계와 호스트 시계 차이를 덮는다
const cur = { id: w.id, plan: "partner", settings };
console.log("1차", await noticeWorkspace(cur, later()));
console.log("2차(같은 이벤트에 다시 보내지 않는다)", await noticeWorkspace(cur, later()));
const sends = must(await db().from("sends").select("id,group_kind,group_key,recipient_count").eq("workspace_id", w.id).eq("group_kind", "result")) as { id: string }[];
const mails: { to: string; subject: string; html: string }[] = [];
for (const s of sends) await dispatchSend(s.id, async (m: any) => { mails.push({ to: m.to, subject: m.subject, html: m.html ?? m.text ?? "" }); return { id: "qa-" + mails.length }; });
console.log("보낸 그룹 발송", JSON.stringify(sends));
for (const m of mails) console.log("MAIL", m.to, "|", m.subject, "|", String(m.html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 400));
console.log("안내 기록", JSON.stringify(must(await db().from("consent_notices").select("contact_id,event_id,kind,cycle_key,email,status,sent_at").eq("workspace_id", w.id).order("event_id"))));
console.log("loadSendWs ok", (await loadSendWs(w.id)).send_enabled);
