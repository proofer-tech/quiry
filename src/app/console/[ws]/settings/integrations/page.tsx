import { db, must } from "@/lib/db";
import { consoleTitle } from "@/lib/console-title";
import { audit, done, settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import { featureAvailable, servicesOn, type ServiceId } from "@/lib/services-on";
import { SERVICES } from "@/lib/services";
import { listDomains } from "@/lib/send-domains";
import { cancelScheduledOnOff, scheduledCount } from "@/lib/send-data";
import IntegrationsPanel, { type Svc } from "./IntegrationsPanel";

export const dynamic = "force-dynamic";

export const generateMetadata = consoleTitle("settings.nav.integrations", true);

const COUNT: Record<ServiceId, { w: number; l: number; k: number }> = { form: { w: 4, l: 4, k: 3 }, link: { w: 3, l: 3, k: 2 }, send: { w: 4, l: 3, k: 2 }, term: { w: 4, l: 3, k: 2 } };
// 시안 순서: 고객, 폼, 링크, 약관과 동의, 센드. term 은 켜고 끄는 값이 있어 저장 대상에 들어간다
const ROWS: readonly ServiceId[] = ["form", "link", "term", "send"];
// 기능 단위 필요(requires 의 { service, feature })가 잠글 때 그 기능을 쓰는 서비스 행에 붙일 안내
const FEATURE: Partial<Record<ServiceId, string>> = { send: "send.ad", term: "term.auto_notice" };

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
    if (!(ROWS as readonly string[]).includes(id)) return false;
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
  // 기능 잠금 안내: 서비스는 켜져 있는데 그 기능이 필요로 하는 서비스가 꺼져 있을 때만 붙인다
  const lock = (id: ServiceId) => { const f = FEATURE[id]; return f && on[id] && !featureAvailable(f, on) ? f : undefined; };
  const svcs: Svc[] = [lead, ...ROWS.map((id) => ({
    id, on: on[id], note: lock(id) ? T(`lock.${lock(id)}`) : undefined, name: T(`${id}.name`), addr: T(`${id}.addr`), desc: T(`${id}.desc`),
    where: Array.from({ length: COUNT[id].w }, (_, i) => T(`${id}.w${i + 1}`)),
    leave: [...Array.from({ length: COUNT[id].l }, (_, i) => T(`${id}.l${i + 1}`)), ...(id === "send" ? [T("send.cancel", { n: sendCancels })] : [])],
    keep: Array.from({ length: COUNT[id].k }, (_, i) => T(`${id}.k${i + 1}`)),
  }))];
  const name = (id: string) => T(`${id}.name`);
  const featNeeds = (id: string) => SERVICES.filter((x) => x.id === id).flatMap((x) => ((x as { requires?: readonly (string | { service: string; feature: string })[] }).requires ?? [])
    .filter((r): r is { service: string; feature: string } => typeof r !== "string").map((r) => T("rel.featItem", { feature: T(`feat.${r.feature}`), svc: name(r.service) })));
  const rel: { name: string; must: string; feat: string[]; opt: string }[] = [
    { name: T("rel.all"), must: T("rel.base"), feat: [], opt: "" },
    { name: name("send"), must: "", feat: featNeeds("send"), opt: T("rel.send") },
    { name: name("form"), must: "", feat: [], opt: T("rel.form") },
    { name: T("rel.inquiryName"), must: "", feat: [], opt: T("rel.inquiry") },
    { name: name("link"), must: "", feat: [], opt: "" },
    { name: name("term"), must: "", feat: featNeeds("term"), opt: "" },
  ];
  // 답장 주소는 보내는 사람 화면(send_sender.reply_to)에서 정한다. 문자 번호와 수신 거부 번호도 같은 값이다.
  const w = must(await db().from("workspaces").select("send_sender").eq("id", ctx.workspace.id).single()) as { send_sender: { reply_to?: string; sms_free?: string; sms_numbers?: { number: string; default?: boolean }[] } | null };
  const ss = w.send_sender ?? {};
  const dom = (await listDomains(ctx.workspace.id)).find((d) => d.status === "verified");
  const sms = ss.sms_numbers?.find((x) => x.default)?.number ?? ss.sms_numbers?.[0]?.number;
  const sendWrite = ctx.can("send.write");
  const change = (item: string) => sendWrite ? <a className="q-btn outline xs" href={`/console/${ws}/settings/app/send/${item}`}>{T("chan.change")}</a> : null;
  const mailNote = [dom ? T("chan.mailDomain", { domain: dom.domain }) : null, ss.reply_to ? T("chan.mailNote", { reply: ss.reply_to }) : T("chan.mailNoteNone")].filter(Boolean).join(" · ");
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
        <h2>{T("relTitle")}</h2>
        <p className="q-muted" style={{ marginTop: -8 }}>{T("relLead")}</p>
        <div className="q-table-wrap"><table className="q-table">
          <thead><tr><th>{T("rel.svc")}</th><th>{T("rel.must")}</th><th>{T("rel.feat")}</th><th>{T("rel.opt")}</th></tr></thead>
          <tbody>{rel.map((r) => <tr key={r.name}><td><b>{r.name}</b></td><td className={r.must ? undefined : "q-muted"}>{r.must || "-"}</td><td className={r.feat.length ? undefined : "q-muted"}>{r.feat.length ? r.feat.map((f) => <div key={f}>{f}</div>) : "-"}</td><td className={r.opt ? undefined : "q-muted"}>{r.opt || "-"}</td></tr>)}</tbody>
        </table></div>
      </section>
      <section className="q-sec">
        <h2>{T("chanTitle")}</h2>
        <p className="q-muted" style={{ marginTop: -8 }}>{T("chanLead")}</p>
        <div className="q-chan">
          <div><span className="lbl">{T("chan.mail")}</span><span>{from}<small>{mailNote}</small></span><span style={{ display: "flex", gap: 8, alignItems: "center" }}><span className="q-chip success dot">{T("chan.mailOn")}</span>{change("sender")}</span></div>
          <div><span className="lbl">{T("chan.sms")}</span><span>{sms ?? T("chan.none")}<small>{T("chan.smsNote")}</small></span><span style={{ display: "flex", gap: 8, alignItems: "center" }}><span className="q-chip memo">{T("chan.pending")}</span>{change("unsub")}</span></div>
          <div><span className="lbl">{T("chan.ad")}</span><span>{ss.sms_free || T("chan.none")}<small>{T("chan.adNote")}</small></span><span>{change("unsub")}</span></div>
        </div>
      </section>
    </>
  );
}
