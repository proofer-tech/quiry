import "server-only";
import { db, must, rpc, type EventRow } from "../db";
import { loadMailCtx, sendMail, esc } from "../mail";
import { alertKey, customerAlert, operatorAlert } from "../payapp-alert";
import { t, tn, type Locale } from "../i18n";
import { memberLocale } from "../locale";
import { chatBaseUrl, formBaseUrl } from "../base-url";
import { formMessage } from "./adapters/webhook";
import {
  BASE_URL, adaptersOf, beginPending, contactLabel, createNotification, defaultDeps, deliver, finishPending, getState,
  loadSite, loadWorkspace, readSettings, type DeliveryPlan, type Deps,
} from "./core";
import { myEventTypes } from "./subscriptions";
import { hideBrandOf } from "@/lib/brand";

// 운영자 알림. 트리거: 새 문의(conversation.opened), 고객 메시지(message.created, sender contact, kind message)
// 대화별로 debounceSec 동안 묶어 한 번 보낸다. 그 대화를 보고 있는 운영자는 뺀다.

export function isOperatorTrigger(e: EventRow) {
  if (e.type === "conversation.opened") return true;
  return e.type === "message.created" && e.payload.sender_type === "contact" && (e.payload.kind ?? "message") === "message";
}

export async function onOperatorEvent(e: EventRow, deps: Deps = defaultDeps) {
  if (!isOperatorTrigger(e)) return { result: "ignored" as const };
  if (e.payload.imported === true) return { result: "ignored" as const }; // 가져온 대화와 메시지는 알리지 않는다(데이터 가져오기)
  const convId = String(e.payload.conversation_id ?? e.aggregate_id);
  // 설문으로 들어온 문의: 설문이 '이 설문만 따로'로 알림을 껐으면 보내지 않는다('사이트와 같게'면 아래 사이트, 워크스페이스 설정을 따른다)
  if (typeof e.payload.form_id === "string") {
    const f = must(await db().from("forms").select("notify_mode,notify_config").eq("id", e.payload.form_id).maybeSingle()) as { notify_mode: string; notify_config: { enabled?: boolean } } | null;
    if (f?.notify_mode === "custom" && f.notify_config?.enabled === false) return { result: "ignored" as const };
  }
  const ws = await loadWorkspace(e.workspace_id);
  if (ws.locked_at) return { result: "ignored" as const }; // 잠긴 워크스페이스(Free 1개만 남김)는 알림 메일, 푸시, 웹훅을 보내지 않는다
  const cw = must(await db().from("conversations").select("widget_id").eq("id", convId).maybeSingle()) as { widget_id: string | null } | null;
  const s = readSettings(ws.settings, await loadSite(cw?.widget_id)); // 묶음 시간은 그 문의가 속한 사이트 값
  const token = await beginPending("operator_notify_state", convId, deps.now());
  if (!token) return { result: "batched" as const };
  await deps.schedule("operator_notify", { conversation_id: convId, workspace_id: ws.id, token }, s.operator.debounceSec);
  return { result: "scheduled" as const, token };
}

type Conv = { id: string; workspace_id: string; widget_id: string | null; contact_id: string; assignee_account_id: string | null; created_at: string };

export async function runOperatorJob(job: Record<string, unknown>, deps: Deps = defaultDeps) {
  const convId = String(job.conversation_id);
  const st = await getState("operator_notify_state", convId);
  if (!st?.pending_since || st.updated_at !== job.token) return { result: "stale" as const };
  const now = deps.now();

  const conv = must(await db().from("conversations").select("id,workspace_id,widget_id,contact_id,assignee_account_id,created_at").eq("id", convId).maybeSingle()) as Conv | null;
  if (!conv) return { result: "gone" as const };
  const ws = await loadWorkspace(conv.workspace_id);
  if (ws.locked_at) { await finishPending("operator_notify_state", convId, now, false); return { result: "locked" as const }; }
  const site = await loadSite(conv.widget_id);
  const s = readSettings(ws.settings, site);

  const since = st.last_sent_at ?? new Date(new Date(conv.created_at).getTime() - 1000).toISOString();
  const msgs = must(await db().from("messages").select("body,created_at").eq("conversation_id", convId)
    .eq("sender_type", "contact").eq("kind", "message").is("import_id", null).gt("created_at", since).order("created_at")) as { body: string; created_at: string }[];
  const isNew = !st.last_sent_at || new Date(conv.created_at) > new Date(st.last_sent_at);
  const type = isNew ? "conversation.opened" : "message.from_contact";

  const contact0 = must(await db().from("contacts").select("name,locked_at").eq("id", conv.contact_id).maybeSingle()) as { name: string | null; locked_at: string | null } | null;
  // Free 한도로 잠긴 고객: 이름, 연락처, 메시지 내용, 페이지 주소를 알림에 싣지 않는다(콘솔 링크와 "잠김" 안내만)
  const locked = !!contact0?.locked_at;
  const contact = locked ? null : contact0;
  const ids = locked ? [] : must(await db().from("contact_identities").select("kind,value").eq("contact_id", conv.contact_id)) as { kind: string; value: string }[];
  const whoIn = (L: Locale) => contactLabel(contact, ids, L);
  const titleIn = (L: Locale, n: number) => locked ? t(L, "notify.operator.titleLocked") : (isNew ? t(L, "notify.operator.titleNewConversation", { name: whoIn(L) }) : tn(L, "notify.operator.titleNewMessages", n, { name: whoIn(L) }));

  // 수신자: 담당자가 있으면 담당자, 없으면 모든 대화를 볼 수 있는 활성 구성원(소유자 포함)
  let recipients: string[] = [];
  if (conv.assignee_account_id) recipients = [conv.assignee_account_id];
  else {
    const members = must(await db().from("memberships").select("account_id").eq("workspace_id", ws.id).eq("status", "active")) as { account_id: string }[];
    const cand = new Set(members.map((m) => m.account_id));
    if (ws.owner_account_id) cand.add(ws.owner_account_id);
    for (const a of cand) {
      // 사이트 범위 그룹은 그 사이트 문의만 본다. 사이트 없는 옛 문의는 기존 판정
      const ok = conv.widget_id
        ? await rpc<boolean>("account_has_site_permission", { p_account: a, p_ws: ws.id, p_site: conv.widget_id, p_keys: ["conversation.read.all"] })
        : await rpc<boolean>("account_has_permission", { p_account: a, p_ws: ws.id, p_key: "conversation.read.all" });
      if (ok) recipients.push(a);
    }
  }

  // 받을 사이트: 담당자 지정 문의도 사이트 범위 밖이면 빼고, 내 알림에서 끈 사이트는 뺀다
  const muted = new Set<string>();
  if (conv.widget_id) {
    const pre = new Set(recipients);
    for (const a of pre) {
      const ok = await rpc<boolean>("account_has_site_permission", { p_account: a, p_ws: ws.id, p_site: conv.widget_id, p_keys: ["conversation.read.all", "conversation.read.assigned"] });
      if (!ok && !(ws.owner_account_id === a)) recipients = recipients.filter((r) => r !== a);
    }
    const prefs = must(await db().from("notify_site_prefs").select("account_id").eq("workspace_id", ws.id).eq("widget_id", conv.widget_id).eq("muted", true).in("account_id", recipients.length ? recipients : ["00000000-0000-0000-0000-000000000000"])) as { account_id: string }[];
    for (const p of prefs) muted.add(p.account_id);
  }

  // 보고 있는 운영자 제외
  const viewSince = new Date(now.getTime() - s.operator.viewingWindowSec * 1000).toISOString();
  const viewing = must(await db().from("operator_presence").select("account_id").eq("conversation_id", convId).gt("last_seen_at", viewSince)) as { account_id: string }[];
  const viewers = new Set(viewing.map((v) => v.account_id));

  const adapters = await adaptersOf(ws.id, "operator", conv.widget_id);
  const report: { account: string; skipped?: string; deliveries?: unknown[] }[] = [];
  const linesIn = (L: Locale) => { if (locked) return [t(L, "notify.operator.lockedLine")]; const l = msgs.slice(-5).map((m) => m.body.slice(0, 400)); return l.length ? l : [t(L, "notify.operator.fallbackLine")]; };

  const mail = await loadMailCtx(ws.id, convId);
  const msgTimes = msgs.map((m) => m.created_at);
  const accs = must(await db().from("accounts").select("id,email,locale").in("id", [...recipients, ...(ws.owner_account_id ? [ws.owner_account_id] : []), "00000000-0000-0000-0000-000000000000"])) as { id: string; email: string; locale: string }[];
  const accountEmail = new Map(accs.map((a) => [a.id, a.email]));
  const accountLoc = new Map(accs.map((a) => [a.id, memberLocale(a.locale)])); // 멤버 알림과 푸시는 받는 멤버의 언어
  for (const acct of recipients) {
    if (muted.has(acct)) { report.push({ account: acct, skipped: "site_muted" }); continue; }
    if (viewers.has(acct)) { report.push({ account: acct, skipped: "viewing" }); continue; }
    const subs = must(await db().from("subscriptions").select("id,adapter_id,target,notification_types").eq("workspace_id", ws.id)
      .eq("account_id", acct).eq("enabled", true).or(conv.widget_id ? `widget_id.is.null,widget_id.eq.${conv.widget_id}` : "widget_id.is.null")) as { id: string; adapter_id: string; target: Record<string, unknown>; notification_types: string[] }[];
    const wantsType = (await myEventTypes(ws.id, acct)).includes(type); // 이벤트 선택은 멤버 단위
    const plans: DeliveryPlan[] = subs
      .filter(() => wantsType)
      // 메일은 구독에 적힌 주소가 아니라 계정 이메일로 보낸다(내 정보에서 바꾼다)
      .map((x) => ({ adapter: adapters.find((a) => a.id === x.adapter_id)!, target: x.target, subscriptionId: x.id }))
      .map((p) => (p.adapter?.kind === "email" ? { ...p, target: { ...p.target, email: accountEmail.get(acct) ?? p.target.email } } : p))
      .filter((p) => !!p.adapter && p.adapter.kind !== "webhook"); // 웹훅은 아래에서 어댑터 events 로 보낸다
    if (!plans.length) { report.push({ account: acct, skipped: "no_subscription" }); continue; }
    const L = accountLoc.get(acct) ?? memberLocale(null);
    const { row, created } = await createNotification({
      workspace_id: ws.id, type, audience: "operator", conversation_id: convId, recipient_account_id: acct, recipient_contact_id: null,
      payload: {
        batch_key: st.pending_since, workspace_name: ws.name, hide_brand: hideBrandOf(ws, "chat"), locale: L,
        title: titleIn(L, msgs.length),
        lines: linesIn(L), url: `${chatBaseUrl()}/console/${ws.slug}/inbox?f=all&c=${convId}&to=${acct}`, contact_label: whoIn(L),
        is_new: isNew, mail, mail_from_name: site?.mail_from_name ?? null, mail_reply_to: site?.mail_reply_to ?? null, times: msgTimes, settings_url: `${chatBaseUrl()}/console/${ws.slug}/settings/me/notifications`,
      },
    });
    if (!created) { report.push({ account: acct, skipped: "duplicate" }); continue; }
    report.push({ account: acct, deliveries: await deliver(row, plans, deps) });
  }

  // 웹훅은 멤버 구독 없이 어댑터의 events 로 한 번만 보낸다
  const hooks = adapters.filter((a) => a.kind === "webhook" && Array.isArray(a.config.events) && (a.config.events as string[]).includes(type));
  if (hooks.length) {
    const email = ids.find((i) => i.kind === "email")?.value ?? "";
    const pg = must(await db().from("conversations").select("page_url,form_id").eq("id", convId).maybeSingle()) as { page_url: string | null; form_id: string | null } | null;
    const fm = pg?.form_id ? must(await db().from("forms").select("title").eq("id", pg.form_id).maybeSingle()) as { title: string } | null : null;
    const w = site;
    const OL = ws.owner_account_id ? accountLoc.get(ws.owner_account_id) ?? memberLocale(null) : memberLocale(null); // 웹훅 기본 문구는 워크스페이스 소유자 언어
    const { row, created } = await createNotification({
      workspace_id: ws.id, type, audience: "operator", conversation_id: convId, recipient_account_id: ws.owner_account_id, recipient_contact_id: null,
      payload: {
        batch_key: `webhook:${st.pending_since}`, workspace_name: ws.name, widget_name: w?.display_name || w?.name || "", locale: OL,
        title: titleIn(OL, msgs.length),
        lines: linesIn(OL), url: `${chatBaseUrl()}/console/${ws.slug}/inbox?f=all&c=${convId}`, contact_label: contact?.name ?? "", contact_email: email,
        page_url: locked ? "" : pg?.page_url ?? "", started_via: pg?.form_id ? "form" : "", form_id: pg?.form_id ?? "", form_name: fm?.title ?? "", last_at: msgTimes[msgTimes.length - 1] ?? now.toISOString(),
      },
    });
    if (created) report.push({ account: "webhook", deliveries: await deliver(row, hooks.map((a) => ({ adapter: a, target: {} })), deps) });
  }

  await finishPending("operator_notify_state", convId, now, true);
  return { result: "done" as const, type, recipients: report };
}

// 설문 변경(form.*): 멤버 메일과 푸시에는 보내지 않고, '설문 변경'을 켠 웹훅(config.events 에 그 이벤트)에만 바로 보낸다.
// 삭제된 설문은 읽을 수 없어 payload 의 form_name, site_id 를 쓴다. form.locked, form.unlocked 는 SQL 이 내는 이벤트를 받아 보낸다.
export const FORM_EVENT_TYPES = ["form.created", "form.updated", "form.status_changed", "form.deleted", "form.locked", "form.unlocked"];
export async function onFormEvent(e: EventRow, deps: Deps = defaultDeps) {
  if (!FORM_EVENT_TYPES.includes(e.type)) return { result: "ignored" as const };
  if (e.payload.imported === true) return { result: "ignored" as const }; // 가져온 이벤트는 웹훅을 보내지 않는다
  const formId = String(e.payload.form_id ?? e.aggregate_id);
  const f = must(await db().from("forms").select("title,widget_id").eq("id", formId).maybeSingle()) as { title: string; widget_id: string } | null;
  const name = f?.title ?? String(e.payload.form_name ?? "");
  const siteId = f?.widget_id ?? (typeof e.payload.site_id === "string" ? e.payload.site_id : null);
  const ws = await loadWorkspace(e.workspace_id);
  const hooks = (await adaptersOf(ws.id, "operator", siteId)).filter((a) => a.kind === "webhook" && Array.isArray(a.config.events) && (a.config.events as string[]).includes(e.type));
  if (!hooks.length) return { result: "no_webhook" as const };
  if (ws.locked_at) return { result: "ignored" as const }; // 잠긴 워크스페이스는 웹훅을 보내지 않는다
  const owner = ws.owner_account_id ? must(await db().from("accounts").select("locale").eq("id", ws.owner_account_id).maybeSingle()) as { locale: string } | null : null;
  const L = memberLocale(owner?.locale);
  const { row, created } = await createNotification({
    workspace_id: ws.id, type: e.type, audience: "operator", conversation_id: null, recipient_account_id: ws.owner_account_id, recipient_contact_id: null,
    payload: {
      batch_key: `form:${e.id}`, workspace_name: ws.name, locale: L, title: formMessage(L, e.type, String(e.payload.status ?? ""), name), lines: [],
      url: `${formBaseUrl()}/console/${ws.slug}/f/${formId}`, form_id: formId, form_name: name, status: String(e.payload.status ?? ""), started_via: "",
    },
  });
  if (!created) return { result: "duplicate" as const };
  return { result: "sent" as const, deliveries: await deliver(row, hooks.map((a) => ({ adapter: a, target: {} })), deps) };
}

// 결제는 됐는데 지급이 실패한 PayApp 통보(payapp_process 가 failed). 알림은 둘이다.
// (1) 프루퍼 운영 워크스페이스(OPERATOR_WORKSPACE_SLUG, 기본 proofer)로: 운영자 웹훅 -> 없으면 소유자 메일 -> 그것도 없으면 console.error. 결제번호, 고객 워크스페이스 이름, 금액, 내부 오류를 싣는다.
// (2) 결제한 고객 워크스페이스의 운영자 웹훅으로: 내부 오류 없이 고객이 아는 말만(payapp-alert.ts). 콘솔 이벤트 payment.grant_failed 는 SQL 이 남긴다.
// 같은 결제(mul_no)의 통보가 다시 와도(PayApp 재전송은 새 통보 행) 알림 키가 같아 한 번만 간다. var1 이 깨져 고객 워크스페이스를 몰라도 (1)은 나간다.
async function alreadySent(wsId: string, key: string) {
  const hit = must(await db().from("notifications").select("id").eq("workspace_id", wsId).eq("type", "payment.grant_failed").eq("payload->>batch_key", key).limit(1)) as { id: number }[];
  return hit.length > 0;
}

export async function alertPaymentFailed(noticeId: number, deps: Deps = defaultDeps) {
  const nt = must(await db().from("payapp_notices").select("raw,error,mul_no").eq("id", noticeId).maybeSingle()) as { raw: Record<string, string>; error: string | null; mul_no: string | null } | null;
  const n = { id: noticeId, mul_no: nt?.mul_no ?? null, error: nt?.error ?? null, raw: nt?.raw ?? null };
  const key = alertKey(n);
  const wsId = String(n.raw?.var1 ?? "").split(":")[0];
  const cws = /^[0-9a-f-]{36}$/i.test(wsId) ? await loadWorkspace(wsId).catch(() => null) : null;
  const out: Record<string, unknown> = { customer: cws ? "pending" : "no_workspace" };

  // (1) 프루퍼 운영자
  const view = operatorAlert(n, cws?.name ?? null);
  try {
    const slug = process.env.OPERATOR_WORKSPACE_SLUG || "proofer";
    const ow = must(await db().from("workspaces").select("id").eq("slug", slug).maybeSingle()) as { id: string } | null;
    if (!ow) { console.error("[payapp] 지급 실패(운영 워크스페이스 없음)", view.title, view.lines.join(" / ")); out.operator = "console"; }
    else {
      const ws = await loadWorkspace(ow.id);
      if (await alreadySent(ws.id, key)) out.operator = "duplicate";
      else {
        const { row } = await createNotification({
          workspace_id: ws.id, type: "payment.grant_failed", audience: "operator", conversation_id: null, recipient_account_id: ws.owner_account_id, recipient_contact_id: null,
          payload: { batch_key: key, workspace_name: ws.name, locale: memberLocale(null), title: view.title, lines: view.lines, url: `${BASE_URL()}/console/${ws.slug}`, form_id: "", form_name: "", status: "", started_via: "" },
        });
        const hooks = (await adaptersOf(ws.id, "operator")).filter((a) => a.kind === "webhook");
        const owner = ws.owner_account_id ? must(await db().from("accounts").select("email").eq("id", ws.owner_account_id).maybeSingle()) as { email: string } | null : null;
        if (hooks.length) out.operator = await deliver(row, hooks.map((a) => ({ adapter: a, target: {} })), deps);
        else if (owner?.email) {
          const r = await sendMail({ to: owner.email, subject: view.title, text: view.lines.join("\n"), html: view.lines.map((l) => `<p>${esc(l)}</p>`).join(""), workspaceId: ws.id }).then(() => "mail", (e) => { console.error("[payapp] alert mail", e instanceof Error ? e.message : "error"); return "mail_failed"; });
          out.operator = r;
          if (r === "mail_failed") console.error("[payapp] 지급 실패", view.title, view.lines.join(" / "));
        } else { console.error("[payapp] 지급 실패(알릴 통로 없음)", view.title, view.lines.join(" / ")); out.operator = "console"; }
      }
    }
  } catch (e) { console.error("[payapp] 지급 실패 운영자 알림 실패", noticeId, e instanceof Error ? e.message : "error", view.lines.join(" / ")); out.operator = "error"; }

  // (2) 고객 워크스페이스
  if (cws) {
    try {
      if (await alreadySent(cws.id, key)) out.customer = "duplicate";
      else {
        const hooks = (await adaptersOf(cws.id, "operator")).filter((a) => a.kind === "webhook");
        const owner = cws.owner_account_id ? must(await db().from("accounts").select("locale").eq("id", cws.owner_account_id).maybeSingle()) as { locale: string } | null : null;
        const L = memberLocale(owner?.locale);
        const c = customerAlert(L);
        const { row } = await createNotification({
          workspace_id: cws.id, type: "payment.grant_failed", audience: "operator", conversation_id: null, recipient_account_id: cws.owner_account_id, recipient_contact_id: null,
          payload: { batch_key: key, workspace_name: cws.name, locale: L, title: c.title, lines: c.lines, url: `${BASE_URL()}/console/${cws.slug}/settings/plan`, form_id: "", form_name: "", status: "", started_via: "" },
        });
        out.customer = hooks.length ? await deliver(row, hooks.map((a) => ({ adapter: a, target: {} })), deps) : "no_webhook";
      }
    } catch (e) { console.error("[payapp] 지급 실패 고객 알림 실패", noticeId, e instanceof Error ? e.message : "error"); out.customer = "error"; }
  }
  return out;
}
