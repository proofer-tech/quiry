import { consoleTitle } from "@/lib/console-title";
import { db, must } from "@/lib/db";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import Icon from "@/components/console/Icon";
import PlanCards from "./PlanCards";

export const dynamic = "force-dynamic";
export const generateMetadata = consoleTitle("settings.nav.plan", true);

// Free 한도(plan 문구, DB 트리거와 같은 값)
const FREE_LIMIT = { contacts: 1000, workspaces: 1, forms: 1, webhooks: 1 } as const;

const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
  const r = await q;
  if (r.error) throw r.error;
  return r.count ?? 0;
};

// 전체 설정 > 요금제: 지금 요금제와 사용량, Free와 Partner 비교, 결제 내역(빈 상태). 결제는 아직 없다
export default async function Plan({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ from?: string }> }) {
  const { ws } = await params;
  const { from } = await searchParams;
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  const L = ctx.locale, T = (k: string, v?: Record<string, string | number>) => t(L, k, v);
  const w = must(await db().from("workspaces").select("plan,owner_account_id").eq("id", ctx.workspace.id).single()) as { plan: string; owner_account_id: string | null };
  const head = { count: "exact" as const, head: true };
  const [contacts, workspaces, forms, webhooks] = await Promise.all([
    count(db().from("contacts").select("id", head).eq("workspace_id", ctx.workspace.id).is("merged_into", null).eq("draft", false)),
    w.owner_account_id ? count(db().from("workspaces").select("id", head).eq("owner_account_id", w.owner_account_id).is("deleted_at", null)) : Promise.resolve(1),
    count(db().from("forms").select("id", head).eq("workspace_id", ctx.workspace.id).neq("status", "archived")),
    count(db().from("channel_adapters").select("id", head).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook")),
  ]);
  const free = w.plan === "free";
  const rows: [string, number, number, string][] = [
    ["settings.plan.useContacts", contacts, FREE_LIMIT.contacts, "settings.plan.unitPeople"],
    ["settings.plan.useWorkspaces", workspaces, FREE_LIMIT.workspaces, "settings.plan.unitCount"],
    ["settings.plan.useForms", forms, FREE_LIMIT.forms, "settings.plan.unitCount"],
    ["settings.plan.useWebhooks", webhooks, FREE_LIMIT.webhooks, "settings.plan.unitCount"],
  ];
  const n = (v: number) => v.toLocaleString(L === "en" ? "en-US" : "ko-KR");
  return (
    <section>
      <h1 className="q-h1">{T("settings.nav.plan")}</h1>
      <p className="q-muted">{T("settings.plan.lead")}</p>
      {from === "term" && <div className="q-from" role="note"><Icon name="info" /><div><b>{T("settings.plan.fromTermTitle")}</b>{T("settings.plan.fromTermBody")}</div></div>}
      <div className="q-sec first">
        <div className="q-sech"><h2>{T("settings.plan.now")} <span className={`q-chip${free ? "" : " brand"}`} style={{ marginLeft: 6 }}>{free ? "Free" : "Partner"}</span></h2></div>
        <div className="q-use">
          {rows.map(([label, v, max, unit]) => {
            const full = free && v >= max;
            return (
              <div key={label} className={`q-um${full ? " full" : ""}`}>
                <span>{T(label)}</span>
                <b className="q-num">{n(v)}{free ? <small> / {n(max)}{T(unit)}</small> : <small>{T(unit)}</small>}</b>
                {free && <div className="q-um-tr"><i style={{ width: `${Math.min(100, Math.round((v / max) * 100))}%` }} /></div>}
              </div>
            );
          })}
        </div>
      </div>
      <div className="q-sec">
        <PlanCards locale={L} plan={w.plan} />
        {free && <p className="q-muted">{T("settings.plan.inquiryNote")}</p>}
      </div>
      <div className="q-sec">
        <h2>{T("settings.plan.period")}</h2>
        <div className="q-empty" style={{ border: "1px dashed var(--q-line)", borderRadius: 12, padding: "28px 16px" }}>{T(free ? "settings.plan.periodEmpty" : "settings.plan.periodNow")}</div>
      </div>
    </section>
  );
}
