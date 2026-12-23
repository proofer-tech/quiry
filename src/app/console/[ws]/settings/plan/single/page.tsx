import { consoleTitle } from "@/lib/console-title";
import { db, must } from "@/lib/db";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import Link from "next/link";
import SinglePacks from "./SinglePacks";
import { getPlanTable } from "@/lib/plan-table";

export const dynamic = "force-dynamic";
export const generateMetadata = consoleTitle("settings.plan.single.title", true);

// 설정 > 요금제 > 개별팩: 앱 하나만 쓸 때 그 앱의 Business 를 여러 개 골라 본다. 결제는 없고 시작하기는 도입 문의를 연다
export default async function PlanSingle({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  const L = ctx.locale, T = (k: string) => t(L, k);
  const on = (must(await db().from("workspace_app_packs").select("pack").eq("workspace_id", ctx.workspace.id)) as { pack: string }[]).map((r) => r.pack);
  const packs = ["chat", "send", "form", "term", "link"].flatMap((c) => getPlanTable().appPacks[c] ?? []);
  return (
    <section>
      <header className="q-head" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
        <Link className="q-link q-backlink" href={`/console/${ws}/settings/plan`}>{T("settings.plan.single.back")}</Link>
        <h1>{T("settings.plan.single.title")}</h1>
        <p className="q-muted">{T("settings.plan.single.lead")}</p>
      </header>
      <SinglePacks locale={L} ws={ws} packs={packs} on={on} />
    </section>
  );
}
