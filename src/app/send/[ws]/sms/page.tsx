import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser, requirePermission } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { servicesOn } from "@/lib/services-on";
import { listTemplates } from "@/lib/send-templates";
import { hasFeature } from "@/lib/plan-table";
import { planPath } from "@/lib/base-url";
import Icon from "@/components/console/Icon";
import { recipientVarsAction } from "../../actions";
import { sendCtx } from "../../title";
import { SendOff } from "../../SendOff";
import { COMPOSE_LABELS, labels } from "../../labels";
import SmsCompose from "./SmsCompose";

export const dynamic = "force-dynamic";

// 문자 작성(시안 NewsSmsTemplate): 템플릿에서 시작, 치환자 넣기, 치환 뒤 바이트와 받는 사람별 미리보기, 템플릿으로 저장
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ tpl?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/console/${ws}/sms`)}`);
  const ctx = await sendCtx(ws);
  await requirePermission(ctx, "send.read");
  const L = ctx.locale, slug = ctx.workspace.slug;
  if (!servicesOn(ctx.workspace.settings).send) return <SendOff L={L} slug={slug} />;
  const smsOk = hasFeature(ctx.workspace, "sms");
  const tpls = (await listTemplates(ctx.workspace.id, "sms")).map((x) => ({ id: x.id, name: x.name, body: x.body }));
  const r = await recipientVarsAction(slug, { mode: "contacts" });
  return (
    <div className="sd-shell">
      <header className="sd-top"><Link href={`/console/${slug}/templates?tab=sms`} className="sd-ib" aria-label={t(L, "send.compose.back")}><Icon name="left" /></Link>
        <span className="sd-prod"><Icon name="send" /><span>{t(L, "send.console.product")}</span></span><span className="sd-vsep" /><span className="sd-muted">{ctx.workspace.name}</span></header>
      <main className="sd-content"><div className="sd-wrap">
        {!smsOk && <div className="sd-fld" role="note"><strong>{t(L, "send.sms.lockTitle")}</strong><p className="sd-muted">{t(L, "send.sms.lockBody")}</p><Link className="sd-btn" href={planPath(slug, "sms")}>{t(L, "send.sms.lockUpgrade")}</Link></div>}
        <SmsCompose ws={slug} T={labels(L, "send.compose", COMPOSE_LABELS)} tpls={tpls} initialId={sp.tpl ?? ""} write={ctx.can("send.write") && !ctx.workspace.locked_at && smsOk}
          people={r.ok ? r.people : []} fieldNames={r.ok ? r.fieldNames : []} />
      </div></main>
    </div>
  );
}
