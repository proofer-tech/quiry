import { consoleTitle } from "@/lib/console-title";
import { db, must } from "@/lib/db";
import { packPayEnabled } from "@/lib/payapp";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import Link from "next/link";
import SinglePacks from "./SinglePacks";
import { getPlanTable } from "@/lib/plan-table";

export const dynamic = "force-dynamic";
export const generateMetadata = consoleTitle("settings.plan.single.title", true);

// 설정 > 요금제 > 개별팩: 앱 하나만 쓸 때 그 앱의 Business 를 담아 한 번에 결제한다. 결제가 닫혀 있으면(PACK_PAY_ENABLED) 담은 팩으로 문의한다
export default async function PlanSingle({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  const L = ctx.locale, T = (k: string) => t(L, k);
  const on = (must(await db().from("workspace_app_packs").select("pack").eq("workspace_id", ctx.workspace.id)) as { pack: string }[]).map((r) => r.pack);
  // 빼기 예약(remove_at) 열이 아직 없는 DB 에서는 예약 없이 본다.
  const rm = await db().from("workspace_app_packs").select("pack,remove_at").eq("workspace_id", ctx.workspace.id);
  const removing = rm.error ? [] : ((rm.data ?? []) as { pack: string; remove_at: string | null }[]).filter((r) => r.remove_at).map((r) => r.pack);
  // 결제일(pack_renews_at)과 결제일 숫자는 개별팩 마이그레이션 전 DB 에는 없다. 읽지 못하면 첫 시작으로 본다.
  const st = await db().from("workspaces").select("pack_renews_at,billing_anchor_day").eq("id", ctx.workspace.id).maybeSingle();
  const wsRow = (st.error ? null : st.data) as { pack_renews_at: string | null; billing_anchor_day: number | null } | null;
  const day = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10);
  const open = packPayEnabled(process.env, ctx.workspace.id);
  const card = open && ctx.isOwner ? await db().from("workspace_billing_cards").select("workspace_id").eq("workspace_id", ctx.workspace.id).maybeSingle() : null;
  const pay = { open, isOwner: ctx.isOwner, hasCard: !!card && !card.error && !!card.data, today: day(new Date().toISOString()), renew: wsRow?.pack_renews_at ? day(wsRow.pack_renews_at) : null, anchor: wsRow?.billing_anchor_day ?? null };
  const packs = ["chat", "send", "form", "term", "link"].flatMap((c) => getPlanTable().appPacks[c] ?? []);
  return (
    <section>
      <header className="q-head" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
        <Link className="q-link q-backlink" href={`/console/${ws}/settings/plan`}>{T("settings.plan.single.back")}</Link>
        <h1>{T("settings.plan.single.title")}</h1>
        <p className="q-muted">{T("settings.plan.single.lead")}</p>
      </header>
      <SinglePacks locale={L} ws={ws} packs={packs} on={on} removing={removing} pay={pay} />
    </section>
  );
}
