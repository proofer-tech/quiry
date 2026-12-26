import { consoleTitle } from "@/lib/console-title";
import { db, must, rpc } from "@/lib/db";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import Icon from "@/components/console/Icon";
import Link from "next/link";
import Inquiry from "../../../Inquiry";
import UpgradeNote, { type FullKey } from "./UpgradeNote";
import PlanCards, { type BizPay } from "./PlanCards";
import { businessPayEnabled, packPayEnabled } from "@/lib/payapp";
import PackResume from "./single/PackResume";
import ChargePanel from "./ChargePanel";
import BillingPanel, { type BillView } from "./BillingPanel";
import { historyLines } from "@/lib/pay-history";
import { billingStatus } from "@/lib/billing-cancel";
import { creditUsage, creditUpcoming, METERS } from "@/lib/credits-data";
import { planLimit, getPlanTable, type LimitKey } from "@/lib/plan-table";

export const dynamic = "force-dynamic";
export const generateMetadata = consoleTitle("settings.nav.plan", true);

// Free 한도(plan 문구, DB 트리거와 같은 값)
const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
  const r = await q;
  if (r.error) throw r.error;
  return r.count ?? 0;
};

// 전체 설정 > 요금제: 지금 요금제와 사용량, Free와 Business 비교, 결제 내역(빈 상태). 결제는 아직 없다
export default async function Plan({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ from?: string }> }) {
  const { ws } = await params;
  const { from } = await searchParams;
  const ctx = await settingsCtx(ws, undefined, "settings/plan");
  const L = ctx.locale, T = (k: string, v?: Record<string, string | number>) => t(L, k, v);
  const w = must(await db().from("workspaces").select("plan,plan_override,owner_account_id,workspace_app_packs(pack)").eq("id", ctx.workspace.id).single()) as { plan: string; plan_override: unknown; owner_account_id: string | null; workspace_app_packs: { pack: string }[] };
  const head = { count: "exact" as const, head: true };
  const [contacts, workspaces, forms, webhooks, everPaid] = await Promise.all([
    count(db().from("contacts").select("id", head).eq("workspace_id", ctx.workspace.id).is("merged_into", null).eq("draft", false)),
    w.owner_account_id ? count(db().from("workspaces").select("id", head).eq("owner_account_id", w.owner_account_id).is("deleted_at", null)) : Promise.resolve(1),
    count(db().from("forms").select("id", head).eq("workspace_id", ctx.workspace.id).neq("status", "archived")),
    count(db().from("channel_adapters").select("id", head).eq("workspace_id", ctx.workspace.id).eq("kind", "webhook")),
    // 환불 문의 단추 조건: 결제가 된 적이 있다(환불, 해지, Free 전환 뒤에도 paid_at 은 남는다)
    count(db().from("payments").select("id", head).eq("workspace_id", ctx.workspace.id).not("paid_at", "is", null)),
  ]);
  const lim = (k: LimitKey) => planLimit(w, k);
  const monthly = lim("monthly_credits");
  const [usage, upcoming] = await Promise.all([creditUsage(ctx.workspace.id).catch(() => []), creditUpcoming(ctx.workspace.id).catch(() => null)]);
  // 잔액 0(한도 있는 플랜만): 다 쓴 상태. credit_available 은 한도 없는 플랜에서 null 이다. 판정 실패는 평소 화면으로 둔다
  const avail = monthly === null ? null : await rpc<number | null>("credit_available", { p_ws: ctx.workspace.id }).catch(() => null);
  const empty = avail !== null && Number(avail) <= 0;
  const used = usage.reduce((a, u) => a + u.credits, 0);
  const COLORS = ["#344FE0", "#9A6400", "#B6BCCB", "#D6DAE4"];
  const shown = usage.filter((u) => (METERS as readonly string[]).includes(u.meter)).slice(0, 4);
  const shownSum = shown.reduce((a, u) => a + u.credits, 0) || 1; // Partner 막대는 보이는 종류의 합을 100%로 둔다
  const payEnabled = process.env.CREDIT_PAY_ENABLED === "1"; // 결제 플래그. 운영에서 켜져 있다(크레딧 충전 결제). Business+ 월 결제와 자동 충전은 BUSINESS_PAY_ENABLED 가 따로 연다
  // Business+ 시작: BUSINESS_PAY_ENABLED 와 PAYAPP_ENABLED 가 모두 켜져 있을 때만 열린다. 카드와 동의 기록이 있으면 등록 결제창에서 돌아온 것이다.
  let bizPay: BizPay = { mode: "off", cardReady: false };
  if (w.plan === "free" && businessPayEnabled(process.env, ctx.workspace.id)) {
    const card = await db().from("workspace_billing_cards").select("card_name,card_mask").eq("workspace_id", ctx.workspace.id).maybeSingle(); // 암호화된 빌키는 읽지 않는다
    const consented = await rpc<boolean>("business_consent_get", { p_ws: ctx.workspace.id }).catch(() => null);
    if (consented !== null) bizPay = { mode: ctx.isOwner ? "owner" : "member", cardReady: ctx.isOwner && !card.error && !!card.data && consented === true, card: ctx.isOwner && !card.error && card.data ? { name: (card.data as { card_name: string | null }).card_name, mask: (card.data as { card_mask: string | null }).card_mask } : null }; // 동의 기록 함수가 없는 DB 에서는 닫아 둔다
  }
  // 개별팩 첫 결제: 카드가 있을 때만 PackResume 이 결제를 요청한다(표시가 있어도 카드 없이 돌아온 화면은 결제하지 않는다).
  let packCardReady = false;
  if (ctx.isOwner && packPayEnabled(process.env, ctx.workspace.id)) { const c = await db().from("workspace_billing_cards").select("workspace_id").eq("workspace_id", ctx.workspace.id).maybeSingle(); packCardReady = !c.error && !!c.data; }
  // 결제 관리: 두 플래그가 모두 켜져 있고 Business 이거나 등록한 카드가 있을 때만 연다. 새 열이나 표가 없는 DB 에서는 읽기가 실패해도 이 영역만 닫는다.
  let bill: BillView | null = null;
  let auto = { pack: null as string | null, paused: false, waitingCard: false };
  if (businessPayEnabled(process.env, ctx.workspace.id)) {
    try {
      const s = await billingStatus({ isOwner: true, workspaceId: ctx.workspace.id }, 10); // 읽기 전용 조회라 소유자가 아니어도 보여 준다. 쓰기는 서버 액션이 소유자를 확인한다
      if (s.ok && (s.plan === "business" || s.card.registered)) {
        const c = s.card as { registered: boolean; card_name?: string | null; card_mask?: string | null };
        bill = {
          isOwner: ctx.isOwner, plan: s.plan, state: s.billing_state, nextAt: s.next_payment_at, graceUntil: s.grace_until, cancelAt: s.cancel_effective_at,
          card: c.registered ? { name: c.card_name ?? null, mask: c.card_mask ?? null } : null,
          payments: historyLines(s.recent_payments),
        };
        const a = await db().from("workspaces").select("auto_charge_pack,auto_charge_paused_at").eq("id", ctx.workspace.id).single();
        if (!a.error) { const r = a.data as { auto_charge_pack: string | null; auto_charge_paused_at: string | null }; auto = { pack: r.auto_charge_pack, paused: !!r.auto_charge_paused_at, waitingCard: s.auto_charge_waiting_card }; }
      }
    } catch { bill = null; }
  }
  // 개별팩 결제 관리: PACK_PAY_ENABLED 가 켜져 있고 쓰는 팩이 있을 때만. 빼기 예약 열(remove_at)이 아직 없는 DB 에서는 예약 없이 읽는다.
  let packView: BillView["pack"] = null;
  if (packPayEnabled(process.env, ctx.workspace.id)) {
    try {
      let rows = await db().from("workspace_app_packs").select("pack,remove_at").eq("workspace_id", ctx.workspace.id);
      if (rows.error) rows = await db().from("workspace_app_packs").select("pack").eq("workspace_id", ctx.workspace.id) as typeof rows;
      const on = (rows.data ?? []) as { pack: string; remove_at?: string | null }[];
      if (on.length) {
        const packs = getPlanTable().appPacks;
        const price = (c: string) => packs[c]?.price_won ?? 0;
        const supply = on.reduce((a, r) => a + price(r.pack), 0);
        const renew = await db().from("workspaces").select("pack_renews_at").eq("id", ctx.workspace.id).single();
        const gr = await db().from("workspaces").select("pack_grace_until").eq("id", ctx.workspace.id).single(); // 열이 없는 DB 는 유예 없이 연다
        packView = {
          items: on.map((r) => ({ pack: r.pack, removeAt: r.remove_at ?? null, price: price(r.pack), credits: packs[r.pack]?.monthly_credits ?? 0 })),
          nextAt: renew.error ? null : (renew.data as { pack_renews_at: string | null }).pack_renews_at,
          monthly: supply + Math.round(supply * 0.1),
          graceUntil: gr.error ? null : (gr.data as { pack_grace_until: string | null }).pack_grace_until,
        };
      }
    } catch { packView = null; }
  }
  if (packView && !bill) {
    bill = { isOwner: ctx.isOwner, plan: w.plan, state: null, nextAt: null, graceUntil: null, cancelAt: null, card: null, payments: [] };
    try {
      const s = await billingStatus({ isOwner: true, workspaceId: ctx.workspace.id }, 10);
      if (s.ok) {
        bill.payments = historyLines(s.recent_payments);
        if (s.card.registered) { const c = s.card as { card_name?: string | null; card_mask?: string | null }; bill.card = { name: c.card_name ?? null, mask: c.card_mask ?? null }; }
      }
    } catch { /* 카드 없이 보인다 */ }
  }
  if (bill && packView) bill.pack = packView;
  const kst = new Date(Date.now() + 9 * 3600_000);
  const nextM = kst.getUTCMonth() === 11 ? 1 : kst.getUTCMonth() + 2;
  const refillDate = L === "en" ? new Date(Date.UTC(2000, nextM - 1, 1)).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : `${nextM}월 1일`;
  const day = (iso: string) => { const d = new Date(Date.parse(iso) + 9 * 3600_000); return L === "en" ? d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
  const partner = monthly === null; // 크레딧 한도가 없는 계약 플랜(Partner)
  const free = w.plan === "free"; // 플랜 코드로 판정한다. 한도 막대는 lim() 값을 직접 쓴다
  const rows: [string, number, number | null, string][] = [
    ["settings.plan.useContacts", contacts, lim("contact_limit"), "settings.plan.unitPeople"],
    ["settings.plan.useWorkspaces", workspaces, lim("workspace_limit"), "settings.plan.unitCount"],
    ["settings.plan.useForms", forms, lim("form_limit"), "settings.plan.unitCount"],
    ["settings.plan.useWebhooks", webhooks, lim("webhook_limit"), "settings.plan.unitCount"],
  ];
  const fullKeys: FullKey[] = [];
  rows.forEach(([label, v, max]) => { const k = ({ "settings.plan.useForms": "forms", "settings.plan.useWorkspaces": "workspaces", "settings.plan.useWebhooks": "webhooks", "settings.plan.useContacts": "contacts" } as Record<string, FullKey>)[label]; if (max !== null && v >= max) fullKeys.push(k); });
  fullKeys.sort((a, b) => ["forms", "workspaces", "webhooks", "contacts"].indexOf(a) - ["forms", "workspaces", "webhooks", "contacts"].indexOf(b));
  const canCharge = w.plan !== "free" || w.workspace_app_packs.length > 0; // Free 이면서 개별팩이 없으면 충전 구역을 숨긴다
  const n = (v: number) => v.toLocaleString(L === "en" ? "en-US" : "ko-KR");
  const refill = T("settings.plan.meterRefill", { date: refillDate, used: n(used) });
  const left = Math.max(0, Number(avail ?? 0)); // 충전 크레딧을 합친 남은 양
  return (
    <section>
      <header className="q-head"><div><h1>{T("settings.nav.plan")}</h1><p className="q-muted">{T("settings.plan.lead")}</p></div></header>
      {ctx.isOwner && packPayEnabled(process.env, ctx.workspace.id) && <PackResume locale={L} ws={ws} cardReady={packCardReady} on={w.workspace_app_packs.map((x) => x.pack)} />}
      {from === "term" && <div className="q-from" role="note"><Icon name="info" /><div><b>{T("settings.plan.fromTermTitle")}</b>{T("settings.plan.fromTermBody")}</div></div>}
      <div className="q-sec first">
        <div className="q-sech"><h2>{T("settings.plan.now")} <span className={`q-chip${free ? "" : " brand"}`} style={{ marginLeft: 6 }}>{w.plan === "business" ? "Business+" : w.plan.charAt(0).toUpperCase() + w.plan.slice(1)}</span></h2><Link className="q-link" href={`/console/${ws}/settings/plan/credits`}>{T("settings.plan.creditLog")}</Link></div>
        {empty && (
          <div className="q-note warn q-empty0" role="status">
            <div className="t">
              <b>{T("settings.plan.empty.title", { date: refillDate })}</b>
              <ul><li>{T("settings.plan.empty.l1")}</li><li>{T("settings.plan.empty.l2")}</li><li>{T("settings.plan.empty.l3")}</li></ul>
              <span className="q-muted">{T(canCharge ? (free ? "settings.plan.empty.pack" : "settings.plan.empty.biz") : "settings.plan.empty.free")}</span>
            </div>
            <div className="acts">{!canCharge ? <a className="q-btn" href="#plans">{T("settings.plan.empty.toBiz")}</a> : <a className="q-btn" href="#charge">{T("settings.plan.empty.charge")}</a>}</div>
          </div>
        )}
        <div className="q-pmeter">
          <div className="q-pmeter-top"><div className="q-pm-k"><span className="q-pm-lab">{T(partner ? "settings.plan.meterLabelUsed" : "settings.plan.meterLabelLeft")}</span><b className={`q-num${empty ? " out" : ""}`}>{partner ? n(used) : <>{n(left)}<small>{T("settings.plan.meterLeft", { max: n(monthly) })}</small></>}</b></div><span className="q-muted">{partner ? T("settings.plan.meterPartner") : refill}</span></div>
          {(monthly !== null || shown.length > 0) && (
            <div className="q-pmeter-tr" role="img" aria-label={T("settings.plan.meterAria", { pct: monthly === null ? 100 : Math.min(100, Math.round((used / monthly) * 100)) })}>
              {shown.map((u, i) => <i key={u.meter} style={{ width: `${Math.min(100, (u.credits / (monthly ?? shownSum)) * 100)}%`, background: COLORS[i] }} />)}
            </div>
          )}
          {shown.length ? (
            <div className="q-pmeter-leg">{shown.map((u, i) => <div key={u.meter}><i style={{ background: COLORS[i] }} /><span>{T(`credit.meter.${u.meter}`)} {n(u.qty)}{T(`credit.unit.${u.meter}`)}</span><b className="q-num">{n(u.credits)}</b></div>)}</div>
          ) : <p className="q-muted">{T("settings.plan.meterNone")}</p>}
        </div>
        <div className="q-use">
          {rows.map(([label, v, max, unit]) => {
            const full = max !== null && v >= max;
            return (
              <div key={label} className={`q-um${full ? " full" : ""}`}>
                <span>{T(label)}</span>
                <b className="q-num">{n(v)}{max !== null ? <small> / {n(max)}{T(unit)}</small> : <small>{T(unit)}</small>}</b>
                {max !== null && <div className="q-um-tr"><i style={{ width: `${Math.min(100, Math.round((v / max) * 100))}%` }} /></div>}
              </div>
            );
          })}
        </div>
        {partner ? null : empty && upcoming && upcoming.firstAt ? (
          <div className="q-swrow mid"><div className="t"><b>{T("settings.plan.empty.heldTitle", { date: day(upcoming.firstAt) })} <span className="q-chip memo">{T("settings.plan.empty.heldChip")}</span></b><span>{T("settings.plan.empty.heldBody", { mails: n(upcoming.firstMails), n: n(upcoming.firstMails * 10) })}</span></div>{free && <a className="q-btn outline xs" href="#plans" style={{ flex: "none" }}>{T("settings.plan.empty.toBiz")}</a>}</div>
        ) : upcoming && upcoming.mails > 0 && upcoming.firstAt ? (
          <div className="q-swrow mid"><div className="t"><b>{T("settings.plan.upcoming")} <span className="q-num">{T("settings.plan.upcomingAbout", { n: n(upcoming.credits) })}</span></b><span>{T("settings.plan.upcomingBody", { date: day(upcoming.firstAt), mails: n(upcoming.firstMails) })}</span></div></div>
        ) : null}
        {free && <UpgradeNote locale={L} full={fullKeys} bizPay={bizPay} />}
        {!partner && canCharge && <div id="charge" style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 24 }}>
          <div className="q-sech"><h2>{T("settings.plan.charge")}</h2></div>
          <ChargePanel locale={L} ws={ws} payEnabled={payEnabled} isOwner={ctx.isOwner} canCharge={canCharge} apps={w.plan === "free" && w.workspace_app_packs.length > 0 ? w.workspace_app_packs.map((x) => x.pack) : undefined} balance={Number(avail ?? 0)} cardPay={bill ? { card: !!bill.card, autoPack: auto.pack, paused: auto.paused } : null} />
        </div>}
      </div>
      {bill && !partner && <div className="q-sec"><BillingPanel locale={L} ws={ws} v={bill} /></div>}
      {everPaid > 0 && <div className="q-sec"><div><Inquiry className="q-btn outline" cta="refund" spot="settings-plan-refund" label={T("settings.plan.mg.refund")} message={T("settings.plan.mg.refundMsg")} /></div></div>}
      <div className="q-sec" id="plans">
        <div className="q-sech"><h2>{T("settings.plan.pick")}</h2><Link className="q-link" href={`/console/${ws}/settings/plan/credits?rate=1`}>{T("settings.plan.creditHow")}</Link></div>
        <PlanCards locale={L} plan={w.plan} ws={ws} bizPay={bizPay} usingPacks={w.plan === "free" && w.workspace_app_packs.length > 0} />
        {!partner && <p className="q-muted">{T("settings.plan.rules")}</p>}
      </div>
    </section>
  );
}
