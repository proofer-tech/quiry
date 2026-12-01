// Free 사용량 운영 알림 시험(로컬 QA DB 전용). 기준을 낮춰 첨부와 메일을 각각 넘기고, 한 번만 가는지와 다음 달에 메일 기준이 다시 사는지 본다.
// 실행: USAGE_ATTACH_LIMIT_BYTES=1000000 USAGE_MAIL_LIMIT=2 OPS_ALERT_EMAIL=<받을 주소> SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=<로컬 키> RESEND_API_KEY=<키> \
//   npx -y tsx --conditions=react-server scripts/test-usage.ts
// 실제 메일: sendMail 집계 확인 1통 + 알림 3통. 시험 워크스페이스(slug test-usage-*)와 첨부 객체 행은 끝나면 지운다.
import { db, must, rpc } from "../src/lib/db";
import { sendMail } from "../src/lib/mail";
import { runUsageAlerts, USAGE_LIMITS } from "../src/lib/usage";

if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(process.env.SUPABASE_URL ?? "")) throw new Error("local only");
const to = process.env.OPS_ALERT_EMAIL ?? "";
const results: boolean[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { results.push(ok); console.log(ok ? "PASS" : "FAIL", name, detail === undefined ? "" : JSON.stringify(detail)); };
const mine = (r: { sent: string[] }, slug: string) => r.sent.filter((s) => s.startsWith(slug + ":")).sort();

const slug = `test-usage-${Date.now().toString(36)}`;
const owner = must(await db().from("accounts").select("id").limit(1).single()) as { id: string };
const ws = must(await db().from("workspaces").insert({ slug, name: "usage test", owner_account_id: owner.id, plan: "free" }).select("id").single()) as { id: string };
const objName = `${ws.id}/test/usage.bin`;
try {
  console.log("limits", USAGE_LIMITS);
  // 1) 기준 아래: 알림 없음
  let r = await runUsageAlerts();
  check("under thresholds: nothing for this workspace", mine(r, slug).length === 0, r);

  // 2) sendMail 이 성공하면 mail_usage 가 1 오른다
  await sendMail({ to, subject: "[quiry QA] usage counter", text: "sendMail mail_usage bump check", html: "<p>sendMail mail_usage bump check</p>", workspaceId: ws.id });
  const u1 = must(await db().from("mail_usage").select("month,sent").eq("workspace_id", ws.id)) as { month: string; sent: number }[];
  check("sendMail bumps mail_usage", u1.length === 1 && u1[0].sent === 1, u1);

  // 3) 첨부 2MB(기준 1MB) + 메일 3통(기준 2): 각각 한 번씩
  const up = await db().storage.from("attachments").upload(objName, Buffer.alloc(2_000_000), { contentType: "application/octet-stream" });
  if (up.error) throw up.error;
  await rpc("mail_usage_bump", { p_ws: ws.id }); await rpc("mail_usage_bump", { p_ws: ws.id });
  r = await runUsageAlerts();
  check("over both: one alert each", JSON.stringify(mine(r, slug)) === JSON.stringify([`${slug}:attachments`, `${slug}:mail`]), r);
  const ev = must(await db().from("events").select("id,payload").eq("workspace_id", ws.id).eq("type", "workspace.usage_threshold").order("id")) as { id: number; payload: Record<string, unknown> }[];
  check("events recorded with metric, value, limit, period", ev.length === 2 && ev.every((e) => ["attachments", "mail"].includes(String(e.payload.metric)) && typeof e.payload.value === "number" && typeof e.payload.limit === "number" && typeof e.payload.period === "string"), ev.map((e) => e.payload));

  // 4) 다음 날 크론: 다시 안 간다
  await rpc("mail_usage_bump", { p_ws: ws.id });
  r = await runUsageAlerts();
  check("next run: no repeat", mine(r, slug).length === 0, r);

  // 5) 다음 달: 지난달에 알린 것으로 옮기면 메일 기준만 다시 산다(첨부는 한 번뿐)
  const mailEv = ev.find((e) => e.payload.metric === "mail")!;
  must(await db().from("events").update({ payload: { ...mailEv.payload, period: "2000-01" } }).eq("id", mailEv.id).select("id"));
  r = await runUsageAlerts();
  check("new month: mail alerts again, attachments not", JSON.stringify(mine(r, slug)) === JSON.stringify([`${slug}:mail`]), r);

  // 6) 지난달 메일만 많고 이번 달이 기준 아래면 알리지 않는다, Partner 는 대상이 아니다
  const hits = await rpc<{ slug: string }[]>("usage_over", { p_attach_bytes: 0, p_mail: 0 });
  check("usage_over excludes proofer", hits.length > 0 && !hits.some((h) => h.slug === "proofer"), hits.length);
  await db().from("events").delete().eq("workspace_id", ws.id).eq("type", "workspace.usage_threshold");
  const hf = await rpc<{ workspace_id: string }[]>("usage_over", { p_attach_bytes: 0, p_mail: 0 });
  check("free without alerts: listed", hf.filter((h) => h.workspace_id === ws.id).length === 2);
  must(await db().from("workspaces").update({ plan: "partner" }).eq("id", ws.id).select("id"));
  const hp = await rpc<{ workspace_id: string }[]>("usage_over", { p_attach_bytes: 0, p_mail: 0 });
  check("partner excluded", !hp.some((h) => h.workspace_id === ws.id));
} finally {
  await db().storage.from("attachments").remove([objName]);
  await db().from("workspaces").delete().eq("id", ws.id);
}
const bad = results.filter((x) => !x).length;
console.log(bad ? `FAIL ${bad}/${results.length}` : `PASS ${results.length}/${results.length}`);
process.exit(bad ? 1 : 0);
