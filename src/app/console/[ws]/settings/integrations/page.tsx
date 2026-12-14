import { db, must } from "@/lib/db";
import { consoleTitle } from "@/lib/console-title";
import { audit, done, settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import { SERVICE_IDS, servicesOn, type ServiceId } from "@/lib/services-on";
import { cancelScheduledOnOff, scheduledCount } from "@/lib/send-data";
import IntegrationsPanel, { type Svc } from "./IntegrationsPanel";

export const dynamic = "force-dynamic";

export const generateMetadata = consoleTitle("settings.nav.integrations", true);

const COUNT: Record<(typeof SERVICE_IDS)[number], { w: number; l: number; k: number }> = { form: { w: 4, l: 4, k: 3 }, link: { w: 3, l: 3, k: 2 }, send: { w: 4, l: 3, k: 2 } };

// 워크스페이스 > 연동(시안 SettingsIntegrations, SettingsIntegrationsOff). 폼, 링크, 센드를 켜고 끈다. 값은 workspaces.settings.services 에 저장한다.
// 끄면 입구(레일, 첫 안내, 권한 묶음, 웹훅 이벤트, 짧은 링크)만 숨기고 기록과 데이터는 그대로 둔다. 저장 권한은 workspace.settings.
export default async function Integrations({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, undefined, "settings/integrations");
  const L = ctx.locale;
  const manage = ctx.can("workspace.settings");
  const on = servicesOn(ctx.workspace.settings);

  async function save(id: string, next: boolean): Promise<boolean> {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings/integrations");
    if (!(SERVICE_IDS as readonly string[]).includes(id)) return false;
    const row = must(await db().from("workspaces").select("settings").eq("id", c.workspace.id).single()) as { settings: Record<string, unknown> | null };
    const cur = servicesOn(row.settings);
    if (cur[id as ServiceId] === next) return true;
    const settings = { ...(row.settings ?? {}), services: { ...cur, [id]: next } };
    must(await db().from("workspaces").update({ settings }).eq("id", c.workspace.id).select("id").single());
    await audit(c, "workspace.services_updated", "workspace", c.workspace.id, { service: id, on: next });
    // 센드를 끄면 예약된 발송은 취소한다(보낸 기록과 고객의 받기 값은 그대로). 끄기 확인 창에 건수를 미리 보여 준다
    if (id === "send" && !next) await cancelScheduledOnOff(c.workspace.id, { type: "operator", id: c.account.id });
    done(ws, "integrations");
    return true;
  }

  const T = (k: string, v?: Record<string, string | number>) => t(L, `settings.integ.${k}`, v);
  const sendCancels = on.send ? await scheduledCount(ctx.workspace.id) : 0;
  // 고객은 별도 서비스지만 모든 서비스가 기대는 기본이라 끌 수 없다(저장 값도 없다)
  const lead: Svc = { id: "lead", on: true, base: { badge: T("cust.badge"), always: T("cust.always") }, name: T("cust.name"), addr: T("cust.addr"), desc: T("cust.desc"), where: [1, 2, 3, 4].map((i) => T(`cust.w${i}`)), leave: [], keep: [] };
  const svcs: Svc[] = [lead, ...SERVICE_IDS.map((id) => ({
    id, on: on[id], name: T(`${id}.name`), addr: T(`${id}.addr`), desc: T(`${id}.desc`),
    where: Array.from({ length: COUNT[id].w }, (_, i) => T(`${id}.w${i + 1}`)),
    leave: [...Array.from({ length: COUNT[id].l }, (_, i) => T(`${id}.l${i + 1}`)), ...(id === "send" ? [T("send.cancel", { n: sendCancels })] : [])],
    keep: Array.from({ length: COUNT[id].k }, (_, i) => T(`${id}.k${i + 1}`)),
  }))];
  const w = must(await db().from("workspaces").select("mail_reply_to").eq("id", ctx.workspace.id).single()) as { mail_reply_to: string | null };
  const from = (process.env.MAIL_FROM ?? "").match(/<([^>]+)>/)?.[1] ?? process.env.MAIL_FROM ?? "noreply@no-reply.proofer.tech";
  return (
    <>
      <header className="q-head"><div><h1>{T("title")}</h1><p className="q-muted" style={{ marginTop: 6 }}>{T("lead")}</p></div></header>
      <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
        <h2>{T("svcTitle")}</h2>
        <IntegrationsPanel svcs={svcs} manage={manage} save={save}
          tx={{ on: t(L, "console.common.switchOn"), off: T("off"), switchLabel: T("switchLabel", { name: "{name}" }), where: T("svcTitle"), error: T("saveError"),
            leaveTitle: T("dlg.title", { name: "{name}" }), leave: T("dlg.leave"), keep: T("dlg.keep"), cancel: T("dlg.cancel"), confirm: T("dlg.confirm", { name: "{name}" }) }} />
      </section>
      <section className="q-sec">
        <h2>{T("chanTitle")}</h2>
        <p className="q-muted" style={{ marginTop: -8 }}>{T("chanLead")}</p>
        <div className="q-chan">
          <div><span className="lbl">{T("chan.mail")}</span><span>{from}<small>{w.mail_reply_to ? T("chan.mailNote", { reply: w.mail_reply_to }) : T("chan.mailNoteNone")}</small></span><span className="q-chip success dot">{T("chan.mailOn")}</span></div>
          <div><span className="lbl">{T("chan.sms")}</span><span>{T("chan.none")}<small>{T("chan.smsNote")}</small></span><span className="q-chip memo">{T("chan.pending")}</span></div>
          <div><span className="lbl">{T("chan.ad")}</span><span>{T("chan.none")}<small>{T("chan.adNote")}</small></span><span className="q-chip memo">{T("chan.pending")}</span></div>
        </div>
      </section>
    </>
  );
}
