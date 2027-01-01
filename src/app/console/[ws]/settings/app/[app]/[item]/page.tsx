import { notFound } from "next/navigation";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import { APP_ITEMS, isSettingsApp } from "@/lib/settings-apps";
import PlaceHolder from "../../../PlaceHolder";
import { readFormDefaults, type FormDefaults } from "@/lib/app-settings";
import { db, must } from "@/lib/db";
import { listSenders } from "@/lib/send-senders";
import { listDomains } from "@/lib/send-domains";
import { visibleSites } from "@/lib/settings/sites";
import type { Sender } from "@/lib/send-blocks";
import FormDefaultsForm from "./FormDefaults";
import { readTerm } from "@/lib/term-settings";
import TermNotice from "./TermNotice";
import { termFromSites } from "@/lib/term-save";
import SendStart from "./SendStart";
import SendSettingsForm from "./SendSettings";
import SendDomains from "./SendDomains";
import SendSendersView from "./SendSenders";
import { hasFeature, planLimit } from "@/lib/plan-table";

export const dynamic = "force-dynamic";

// 고객, 폼, 센드 설정 화면 자리. 본문은 앱마다 하위 티켓이 채운다
export default async function AppSetting({ params }: { params: Promise<{ ws: string; app: string; item: string }> }) {
  const { ws, app, item } = await params;
  const entry = isSettingsApp(app) ? APP_ITEMS[app].find((i) => i.href === `/app/${app}/${item}`) : undefined;
  if (!entry) notFound();
  // perm 이 배열인 항목(고객 가져오기와 내보내기)은 자기 page.tsx 가 권한을 본다
  const ctx = await settingsCtx(ws, typeof entry.perm === "string" ? entry.perm : undefined, `settings/app/${app}/${item}`);
  if (app === "form") {
    const d = readFormDefaults(ctx.workspace.settings);
    const init: FormDefaults = { header_source: d.header_source ?? "site", done_message: d.done_message ?? "" };
    return <FormDefaultsForm ws={ws} locale={ctx.locale} initial={init} manage={ctx.can("workspace.settings")} />;
  }
  if (app === "term") {
    const w = must(await db().from("workspaces").select("plan,plan_override,settings,workspace_app_packs(pack)").eq("id", ctx.workspace.id).single()) as { plan: string; plan_override: unknown; workspace_app_packs?: { pack: string }[]; settings: Record<string, unknown> | null };
    const tm = readTerm(w.settings, w);
    return <TermNotice ws={ws} locale={ctx.locale} term={tm} partner={hasFeature(w, "consent_notice_mail")} manage={ctx.can("workspace.settings")} sites={await termFromSites(ctx, w.settings)} />;
  }
  if (app === "send" && item === "domain") {
    const w = must(await db().from("workspaces").select("plan,plan_override,send_domain_id,send_sender").eq("id", ctx.workspace.id).single()) as { plan: string; plan_override: unknown; workspace_app_packs?: { pack: string }[]; send_domain_id: string | null; send_sender: Sender | null };
    return <SendDomains ws={ws} locale={ctx.locale} initial={await listDomains(ctx.workspace.id)} limit={planLimit(w, "send_domain_limit")} usedId={w.send_domain_id} usedBy={w.send_sender?.from_name ?? ""} manage={ctx.can("send.write")} />;
  }
  if (app === "send" && item === "start") {
    const [doms, senders, w] = await Promise.all([listDomains(ctx.workspace.id), listSenders(ctx.workspace.id), db().from("workspaces").select("plan,plan_override,settings,workspace_app_packs(pack)").eq("id", ctx.workspace.id).single().then((r) => must(r) as { plan: string; plan_override: unknown; workspace_app_packs?: { pack: string }[]; settings: Record<string, unknown> | null })]);
    const tm = readTerm(w.settings, w);
    const v = doms.find((d) => d.status === "verified");
    // 보내는 사람 표에 행이 없으면 listSenders 가 workspaces 의 옛 값으로 폴백한다. 이름이 비어 있으면 주소 앞부분을 쓴다.
    return <SendStart L={ctx.locale} s={{ slug: ws, domain: v ? { name: v.domain, at: v.verified_at } : null, senders: senders.map((x) => x.name || x.local_part), partner: hasFeature(ctx.workspace, "consent_notice_mail"), auto: { notice: tm.autoNotice.on, reconfirm: tm.reconfirm.on } }} />;
  }
  if (app === "send") {
    const w = must(await db().from("workspaces").select("send_sender").eq("id", ctx.workspace.id).single()) as { send_sender: Sender | null };
    const s = w.send_sender ?? {};
    if (item === "sender") {
      const ss = await listSenders(ctx.workspace.id);
      const doms = await listDomains(ctx.workspace.id);
      const sites = await visibleSites(ctx);
      // 공통 값 판정은 이 계정에 보이는 사이트가 아니라 워크스페이스의 사이트 수로 한다(발송 판정과 같다)
      const multiSite = (must(await db().from("widgets").select("id").eq("workspace_id", ctx.workspace.id).limit(2)) as { id: string }[]).length > 1;
      return <SendSendersView ws={ws} locale={ctx.locale} manage={ctx.can("send.write")} multiSite={multiSite} partner={hasFeature(ctx.workspace, "send_senders")} sites={sites.map((x) => ({ id: x.id, name: x.name, icon: x.icon }))}
        domains={doms.map((d) => ({ id: d.id, domain: d.domain, verified: d.status === "verified" }))} senders={ss.map((x) => ({ id: x.id, name: x.name, local_part: x.local_part, domain_id: x.domain_id, sites: x.sites, reply_to: x.reply_to ?? "", company: x.company ?? "", footer_address: x.footer_address ?? "", contact: x.contact ?? "", legacy: x.legacy }))}
        extra={{ company: s.company ?? "", address: s.address ?? "", contact: s.contact ?? "", reply_to: s.reply_to ?? "", unsub_text: s.unsub_text ?? "" }} />;
    }
    const init = { btn_color: s.btn_color ?? "", unsub_text: s.unsub_text ?? "", sms_free: s.sms_free ?? "", sms_numbers: s.sms_numbers ?? [] };
    return <SendSettingsForm ws={ws} locale={ctx.locale} initial={init} manage={ctx.can("send.write")} />;
  }
  return <PlaceHolder L={ctx.locale} title={t(ctx.locale, entry.label)} />;
}
