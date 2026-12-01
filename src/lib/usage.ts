import "server-only";
import { rpc } from "./db";
import { esc, facts, mailLayout, sendMail } from "./mail";
import { t } from "./i18n";

// Free 워크스페이스 사용량 운영 알림 기준. 바꾸는 곳은 여기 한 곳이다(환경변수가 있으면 그 값).
// 막지 않고 고객에게 알리지 않는다. 프루퍼 운영자(OPS_ALERT_EMAIL, 없으면 OWNER_EMAIL)에게만 메일을 보낸다.
export const USAGE_LIMITS = {
  attachBytes: Number(process.env.USAGE_ATTACH_LIMIT_BYTES) || 1024 ** 3, // 첨부 합계 1GB
  mailPerMonth: Number(process.env.USAGE_MAIL_LIMIT) || 2000, // KST 한 달 메일 2,000통
};

type Hit = { workspace_id: string; slug: string; name: string; owner_email: string | null; metric: "attachments" | "mail"; value: number; lim: number; period: string };

const L = "ko" as const;
const fmt = (metric: Hit["metric"], n: number) =>
  metric === "attachments" ? `${(n / 1024 ** 2).toFixed(1)} MB` : n.toLocaleString("ko-KR");

// 기준을 넘었고 아직 알리지 않은 것마다 메일 한 통을 보내고, 보낸 뒤 이벤트를 남긴다(usage_over 가 이 이벤트로 중복을 거른다).
// 보내기에 실패하면 이벤트를 남기지 않아 다음 날 다시 시도한다.
export async function runUsageAlerts() {
  const to = process.env.OPS_ALERT_EMAIL || process.env.OWNER_EMAIL;
  if (!to) throw new Error("ops_alert_email_missing");
  const hits = (await rpc<Hit[]>("usage_over", { p_attach_bytes: USAGE_LIMITS.attachBytes, p_mail: USAGE_LIMITS.mailPerMonth })) ?? [];
  const sent: string[] = [], errors: string[] = [];
  for (const h of hits) {
    const metric = t(L, `mail.usageAlert.metric.${h.metric}`);
    const value = fmt(h.metric, h.value), limit = fmt(h.metric, h.lim);
    const period = h.period === "all" ? t(L, "mail.usageAlert.period.all") : h.period;
    const rows: [string, string][] = [
      [t(L, "mail.usageAlert.fact.workspace"), h.name], [t(L, "mail.usageAlert.fact.slug"), h.slug],
      [t(L, "mail.usageAlert.fact.owner"), h.owner_email ?? "-"], [t(L, "mail.usageAlert.fact.metric"), metric],
      [t(L, "mail.usageAlert.fact.value"), value], [t(L, "mail.usageAlert.fact.limit"), limit], [t(L, "mail.usageAlert.fact.period"), period],
    ];
    const title = t(L, "mail.usageAlert.title");
    try {
      await sendMail({
        to, locale: L,
        subject: t(L, "mail.usageAlert.subject", { workspace: h.name, slug: h.slug, metric }),
        text: `${title}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${t(L, "mail.usageAlert.footNote")}`,
        html: mailLayout({
          brand: { name: "quiry", logo: null }, preheader: t(L, "mail.usageAlert.preheader", { metric, value, limit }), title,
          body: facts(rows.map(([k, v]) => [k, esc(v)])), footNote: t(L, "mail.usageAlert.footNote"),
        }, L),
      });
      await rpc("emit_event", {
        p_ws: h.workspace_id, p_type: "workspace.usage_threshold", p_agg_type: "workspace", p_agg_id: h.workspace_id, p_actor: { type: "system" },
        p_payload: { metric: h.metric, value: h.value, limit: h.lim, period: h.period, visibility: "internal" },
      });
      sent.push(`${h.slug}:${h.metric}`);
    } catch (e) {
      errors.push(`${h.slug}:${h.metric} ${(e as Error).message.slice(0, 200)}`);
    }
  }
  return { found: hits.length, sent, errors };
}
