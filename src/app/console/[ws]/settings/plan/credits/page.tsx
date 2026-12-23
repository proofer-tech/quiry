import { consoleTitle } from "@/lib/console-title";
import { db, must } from "@/lib/db";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import { creditBalance, creditLog, kstMonth, monthlyOf } from "@/lib/credits-data";
import CreditLog from "./CreditLog";

export const dynamic = "force-dynamic";
export const generateMetadata = consoleTitle("settings.plan.creditLog", true);

// 전체 설정 > 요금제 > 크레딧 사용 내역: 원장 한 줄씩과 단가 표. 달과 쓴 것으로 거르고 아래로 내리면 이어서 불러온다.
export default async function Credits({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ m?: string; k?: string; rate?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, undefined, "settings/plan/credits");
  const L = ctx.locale;
  const w = must(await db().from("workspaces").select("plan,plan_override,created_at,workspace_app_packs(pack)").eq("id", ctx.workspace.id).single()) as { plan: string; plan_override: unknown; created_at: string; workspace_app_packs: { pack: string }[] };
  const cur = kstMonth(sp.m);
  const meter = sp.k && sp.k !== "all" ? sp.k : null;
  const [first, balance] = await Promise.all([creditLog(ctx.workspace.id, cur.ym, meter, null), creditBalance(ctx.workspace.id)]);
  // 달 고르기: 이번 달부터 워크스페이스를 만든 달까지(최대 24개월)
  const now = kstMonth();
  const months: string[] = [];
  let [y, mo] = now.ym.split("-").map(Number);
  const start = kstMonth(undefined, Date.parse(w.created_at)).ym;
  for (let i = 0; i < 24; i++) { const k = `${y}-${String(mo).padStart(2, "0")}`; months.push(k); if (k <= start) break; mo--; if (mo === 0) { mo = 12; y--; } }
  if (!months.includes(cur.ym)) months.push(cur.ym);
  return (
    <section>
      <header className="q-head"><div><h1>{t(L, "credit.log.title")}</h1><p className="q-muted">{t(L, "credit.log.lead")}</p></div></header>
      <CreditLog ws={ws} locale={L} ym={cur.ym} meter={meter} months={months} monthly={monthlyOf(w)} balance={balance} initial={first} openRate={sp.rate === "1"} />
    </section>
  );
}
