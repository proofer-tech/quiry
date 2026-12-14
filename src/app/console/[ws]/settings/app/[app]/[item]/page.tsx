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
import SendSettingsForm from "./SendSettings";
import SendDomains from "./SendDomains";
import SendSendersView from "./SendSenders";

export const dynamic = "force-dynamic";

// 고객, 폼, 센드 설정 화면 자리. 본문은 앱마다 하위 티켓이 채운다
export default async function AppSetting({ params }: { params: Promise<{ ws: string; app: string; item: string }> }) {
  const { ws, app, item } = await params;
  const entry = isSettingsApp(app) ? APP_ITEMS[app].find((i) => i.href === `/app/${app}/${item}`) : undefined;
  if (!entry) notFound();
  const ctx = await settingsCtx(ws, entry.perm ?? undefined, `settings/app/${app}/${item}`);
  if (app === "form") {
    const d = readFormDefaults(ctx.workspace.settings);
    const init: FormDefaults = { header_source: d.header_source ?? "site", done_message: d.done_message ?? "" };
    return <FormDefaultsForm ws={ws} locale={ctx.locale} initial={init} manage={ctx.can("workspace.settings")} />;
  }
  if (app === "send" && item === "domain") {
    const w = must(await db().from("workspaces").select("plan,send_domain_id,send_sender").eq("id", ctx.workspace.id).single()) as { plan: string; send_domain_id: string | null; send_sender: Sender | null };
    return <SendDomains ws={ws} locale={ctx.locale} initial={await listDomains(ctx.workspace.id)} free={w.plan === "free"} usedId={w.send_domain_id} usedBy={w.send_sender?.from_name ?? ""} manage={ctx.can("send.write")} />;
  }
  if (app === "send") {
    const w = must(await db().from("workspaces").select("send_sender").eq("id", ctx.workspace.id).single()) as { send_sender: Sender | null };
    const s = w.send_sender ?? {};
    if (item === "sender") {
      const ss = await listSenders(ctx.workspace.id);
      const doms = await listDomains(ctx.workspace.id);
      const sites = await visibleSites(ctx);
      return <SendSendersView ws={ws} locale={ctx.locale} manage={ctx.can("send.write")} partner={ctx.workspace.plan === "partner"} sites={sites.map((x) => ({ id: x.id, name: x.name, icon: x.icon }))}
        domains={doms.map((d) => ({ id: d.id, domain: d.domain, verified: d.status === "verified" }))} senders={ss.map((x) => ({ id: x.id, name: x.name, local_part: x.local_part, domain_id: x.domain_id, sites: x.sites, legacy: x.legacy }))}
        extra={{ company: s.company ?? "", address: s.address ?? "", contact: s.contact ?? "", reply_to: s.reply_to ?? "", unsub_text: s.unsub_text ?? "" }} />;
    }
    const init = { btn_color: s.btn_color ?? "", unsub_text: s.unsub_text ?? "", sms_free: s.sms_free ?? "", sms_numbers: s.sms_numbers ?? [] };
    return <SendSettingsForm ws={ws} locale={ctx.locale} initial={init} manage={ctx.can("send.write")} />;
  }
  return <PlaceHolder L={ctx.locale} title={t(ctx.locale, entry.label)} />;
}
