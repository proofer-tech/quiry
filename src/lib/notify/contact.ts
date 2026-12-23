import "server-only";
import { db, must, type EventRow } from "../db";
import { avatarMailUrl, loadMailCtx } from "../mail";
import { signedView } from "../reply";
import { customerView, readAgentDisplay } from "../agent-display";
import { agentSubject, siteSettings } from "../site-view";
import { pushReply } from "../customer-push";
import { createLinkToken } from "../linkkey";
import { chatBaseUrl, formBaseUrl } from "../base-url";
import { t, tn } from "../i18n";
import { customerLocale } from "../locale";
import {
  BASE_URL, adaptersOf, beginPending, createNotification, defaultDeps, deliver, finishPending, getState, loadSite, loadWorkspace,
  readSettings, reschedule, type DeliveryPlan, type Deps,
} from "./core";
import { hideBrandOf } from "@/lib/brand";
import { isConvOff } from "./off";

// 고객 알림(요구 7). 트리거: 운영자의 공개 메시지(message.created, sender operator, kind message)
// 1) 대화별 예약 하나(delaySec 뒤). 그 사이 답장은 같은 예약에 묶인다
// 2) 실행 때: 고객이 읽었으면 취소, 위젯을 보고 있으면 다시 예약, 마지막 발송 뒤 minIntervalSec 안이면 남은 만큼 미룬다
// 3) 통과하면 마지막 읽음 뒤 운영자 메시지를 한 알림으로 묶어 고객 연락처(notify=true)로 보낸다

export function isContactTrigger(e: EventRow) {
  return e.type === "message.created" && e.payload.sender_type === "operator"
    && (e.payload.kind ?? "message") === "message" && (e.payload.visibility ?? "public") === "public";
}

export async function onContactEvent(e: EventRow, deps: Deps = defaultDeps) {
  if (!isContactTrigger(e)) return { result: "ignored" as const };
  if (e.payload.imported === true) return { result: "ignored" as const }; // 가져온 메시지는 고객에게 알리지 않는다(앱 푸시와 이메일 모두)
  const convId = String(e.payload.conversation_id ?? e.aggregate_id);
  const ws = await loadWorkspace(e.workspace_id);
  if (ws.locked_at) return { result: "ignored" as const }; // 잠긴 워크스페이스는 고객 알림과 앱 푸시도 보내지 않는다
  const cw = must(await db().from("conversations").select("widget_id,contact_id").eq("id", convId).maybeSingle()) as { widget_id: string | null; contact_id: string } | null;
  const s = readSettings(ws.settings, await loadSite(cw?.widget_id)); // 보내는 시간은 그 문의가 속한 사이트 값
  // 앱 알림은 답장마다 바로 간다(이메일 3분 묶음과 별개). 고객이 푸시를 눌러 읽으면 아래 예약 잡이 read_cancelled 로 이메일을 건너뛴다
  if (cw) await pushReply({ id: convId, contact_id: cw.contact_id, widget_id: cw.widget_id }, String(e.payload.preview ?? "")).catch(() => null);
  const token = await beginPending("contact_notify_state", convId, deps.now());
  if (!token) return { result: "batched" as const };
  await deps.schedule("contact_notify", { conversation_id: convId, workspace_id: ws.id, token }, s.contact.delaySec);
  return { result: "scheduled" as const, token };
}

type Conv = {
  id: string; workspace_id: string; widget_id: string | null; contact_id: string; page_url: string | null;
  contact_unread_count: number; contact_last_read_at: string | null; created_at: string;
};

// key 는 7일 열쇠(linkkey.ts). 다른 기기에서도 확인 코드 없이 그 대화를 열게 한다. 메일과 문자 링크가 같은 주소를 쓴다. 해시(#v=)는 싣지 않는다
// 설치 코드가 확인된 사이트(installed)의 page_url 이면 그 페이지에서 위젯을 연다(런처를 숨겨도 w.js 가 quiry_open 을 처리한다).
// 그 밖(page_url 없음, form 호스트, 설치 미확인)은 고객용 대화 화면 chat.quiry.me/c/<사이트>/<대화> 로 보낸다
export function openLink(o: { pageUrl: string | null; installed: boolean; fallbackOrigin?: string | null; slug?: string | null; convId: string; key?: string }) {
  const { pageUrl, installed, convId, key } = o;
  const onForm = (() => { try { return !!pageUrl && new URL(pageUrl).host === new URL(formBaseUrl()).host; } catch { return false; } })();
  const site = installed && !onForm ? pageUrl || o.fallbackOrigin || null : null;
  const withKey = (u: URL) => { if (key) u.searchParams.set("quiry_key", key); u.hash = ""; return u.toString(); };
  try {
    if (site) {
      const u = new URL(site);
      u.searchParams.set("quiry_open", convId);
      return withKey(u);
    }
    if (o.slug) return withKey(new URL(`${chatBaseUrl()}/c/${encodeURIComponent(o.slug)}/${convId}`));
  } catch { /* 아래 홈 대체 */ }
  return `${chatBaseUrl()}/?quiry_open=${convId}${key ? `&quiry_key=${key}` : ""}`;
}

export async function runContactJob(job: Record<string, unknown>, deps: Deps = defaultDeps) {
  const convId = String(job.conversation_id);
  const st = await getState("contact_notify_state", convId);
  if (!st?.pending_since || st.updated_at !== job.token) return { result: "stale" as const };
  const now = deps.now();

  const conv = must(await db().from("conversations")
    .select("id,workspace_id,widget_id,contact_id,page_url,contact_unread_count,contact_last_read_at,created_at,form_id")
    .eq("id", convId).maybeSingle()) as Conv | null;
  if (!conv) return { result: "gone" as const };
  const ws = await loadWorkspace(conv.workspace_id);
  if (ws.locked_at) { await finishPending("contact_notify_state", convId, now, false); return { result: "locked" as const }; }
  // 고객이 이 문의의 답변 알림을 껐다(메일, 문자 링크나 위젯 내 정보). 답변은 문의에 남고 메일과 문자만 보내지 않는다
  if (await isConvOff(convId)) { await finishPending("contact_notify_state", convId, now, false); return { result: "notify_off" as const }; }
  const site = await loadSite(conv.widget_id);
  const s = readSettings(ws.settings, site);
  // 설문으로 시작한 대화: 설문이 '이 설문만 따로'면 고객 알림 채널을 설문 값으로 바꾼다
  const formId = (conv as { form_id?: string | null }).form_id;
  if (formId) {
    const f = must(await db().from("forms").select("notify_mode,notify_config").eq("id", formId).maybeSingle()) as { notify_mode: string; notify_config: { customer_email?: boolean; customer_sms?: boolean } } | null;
    if (f?.notify_mode === "custom") s.contact.channels = ["email", "sms"].filter((c) => (c === "email" ? f.notify_config.customer_email : f.notify_config.customer_sms) === true);
  }
  const payload = { conversation_id: convId, workspace_id: ws.id };

  // 고객이 이미 읽었다
  if (conv.contact_unread_count === 0) {
    await finishPending("contact_notify_state", convId, now, false);
    return { result: "read_cancelled" as const };
  }

  // 고객이 지금 위젯을 보고 있다(패널 열림 + 최근 활동)
  const activeSince = new Date(now.getTime() - s.contact.activeWindowSec * 1000).toISOString();
  const active = must(await db().from("devices").select("id").eq("contact_id", conv.contact_id).eq("panel_open", true)
    .gt("last_active_at", activeSince).limit(1)) as { id: string }[];
  if (active.length) {
    const token = await reschedule("contact_notify_state", convId, now);
    await deps.schedule("contact_notify", { ...payload, token }, s.contact.activeWindowSec);
    return { result: "active_rescheduled" as const, delaySec: s.contact.activeWindowSec };
  }

  // 최소 간격
  if (st.last_sent_at) {
    const elapsed = (now.getTime() - new Date(st.last_sent_at).getTime()) / 1000;
    if (elapsed < s.contact.minIntervalSec) {
      const wait = Math.ceil(s.contact.minIntervalSec - elapsed);
      const token = await reschedule("contact_notify_state", convId, now);
      await deps.schedule("contact_notify", { ...payload, token }, wait);
      return { result: "min_interval_rescheduled" as const, delaySec: wait };
    }
  }

  // 마지막 읽음 뒤, 그리고 지난번 알림에 이미 담긴 것은 빼고
  const floor = new Date(new Date(conv.created_at).getTime() - 1000).toISOString();
  const since = [conv.contact_last_read_at, st.last_sent_at, floor].filter(Boolean).sort().pop()!;
  const msgs = must(await db().from("messages").select("body,created_at,sender_account_id,ai,sender_view").eq("conversation_id", convId)
    .eq("sender_type", "operator").eq("kind", "message").is("import_id", null).gt("created_at", since).order("created_at")) as { body: string; created_at: string; sender_account_id: string | null; ai: boolean; sender_view: unknown }[];
  if (!msgs.length) {
    await finishPending("contact_notify_state", convId, now, false);
    return { result: "nothing_to_send" as const };
  }

  // 대상: notify=true 연락처 중 워크스페이스가 켠 채널(email -> 메일 어댑터, phone -> 문자 어댑터)
  const ids = must(await db().from("contact_identities").select("kind,value").eq("contact_id", conv.contact_id).eq("notify", true).order("kind")) as { kind: string; value: string }[];
  const adapters = await adaptersOf(ws.id, "contact", conv.widget_id);
  const plans: DeliveryPlan[] = [];
  for (const id of ids) {
    const kind = id.kind === "email" ? "email" : id.kind === "phone" ? "sms" : null;
    if (!kind || !s.contact.channels.includes(kind)) continue;
    const ad = adapters.find((a) => a.kind === kind);
    if (ad) plans.push({ adapter: ad, target: kind === "email" ? { email: id.value } : { phone: id.value } });
  }
  if (!plans.length) {
    await finishPending("contact_notify_state", convId, now, false);
    return { result: "no_target" as const };
  }

  const w = conv.widget_id ? must(await db().from("widgets").select("allowed_origins,core_seen_at,page_slug").eq("id", conv.widget_id).maybeSingle()) as { allowed_origins: string[]; core_seen_at: string | null; page_slug: string | null } | null : null;
  // 열쇠는 알림 받는 첫 식별자(이메일 우선)에 묶는다. 그 식별자가 지워지면 열쇠도 무효
  const keyId = ids.find((i) => i.kind === "email") ?? ids[0];
  const key = keyId ? await createLinkToken({ ws: ws.id, conv: convId, contact: conv.contact_id, kind: keyId.kind, value: keyId.value }) : undefined;
  const mail = await loadMailCtx(ws.id, convId);
  // 받는 사람(고객) 언어: contacts.locale, 없으면 워크스페이스 위젯 언어(auto 는 ko)
  const cl = (await db().from("contacts").select("locale").eq("id", conv.contact_id).maybeSingle()).data as { locale: string | null } | null;
  const L = customerLocale(cl?.locale, siteSettings(ws.settings, site));
  const aids = [...new Set(msgs.map((m) => m.sender_account_id).filter(Boolean))] as string[];
  const accs = aids.length ? ((await db().from("accounts").select("id,name").in("id", aids)).data ?? []) as { id: string; name: string | null }[] : [];
  // 메일 본문에는 설정한 이름 방식과 사진 방식으로 바꾼 값만 담는다(웹훅과 콘솔은 원래 이름)
  const wsRow = must(await db().from("workspaces").select("theme").eq("id", ws.id).single()) as { theme: unknown };
  const subj = agentSubject({ name: ws.name, theme: wsRow.theme, settings: ws.settings }, site); // 사이트면 사이트 이름과 파비콘, 워크스페이스면 워크스페이스 이름과 로고
  const brandName = subj.theme.name, brandLogo = (subj.theme.logo.light as string | null) ?? null;
  const logoMode = readAgentDisplay(subj.settings).avatar === "logo";
  const replies = await Promise.all(msgs.map(async (m) => {
    // 보낸 때 이름과 사진을 저장해 둔 메시지는 그 값으로(AI 답변은 로고라 사진 주소를 그대로 쓴다). 옛 메시지는 지금 값으로 계산
    const sv = await signedView(m.sender_view);
    // 멤버 사진 방식은 서명 주소가 메일 안에서 만료되므로 공개 사진 주소를 쓴다(메일은 보낸 직후라 사진이 달라질 틈이 거의 없다)
    if (sv) return { name: sv.name, at: m.created_at, body: m.body.slice(0, 1000), letter: sv.letter, avatar: sv.letter || !m.sender_account_id ? sv.avatar : avatarMailUrl(m.sender_account_id), ai: m.ai };
    const acc = accs.find((a) => a.id === m.sender_account_id) ?? null;
    const x = customerView(subj, acc);
    return { name: x.name, at: m.created_at, body: m.body.slice(0, 1000), letter: x.letter, avatar: logoMode ? x.avatar : acc ? avatarMailUrl(acc.id) : null, ai: false };
  }));
  const { row, created } = await createNotification({
    workspace_id: ws.id, type: "message.from_operator", audience: "contact", conversation_id: convId,
    recipient_account_id: null, recipient_contact_id: conv.contact_id,
    payload: {
      batch_key: st.pending_since, workspace_name: brandName, hide_brand: hideBrandOf(ws, "chat"), title: tn(L, "notify.contact.title", msgs.length, { workspace: brandName }), locale: L,
      lines: msgs.map((m) => m.body.slice(0, 1000)), url: openLink({ pageUrl: conv.page_url, installed: !!w?.core_seen_at, fallbackOrigin: formId ? null : w?.allowed_origins?.[0] ?? null, slug: w?.page_slug, convId, key }), message_count: msgs.length, mail: { ...mail, logo: brandLogo }, mail_from_name: site?.mail_from_name ?? null, mail_reply_to: site?.mail_reply_to ?? null, replies,
    },
  });
  const deliveries = created ? await deliver(row, plans, deps) : [];
  await finishPending("contact_notify_state", convId, now, true);
  return { result: created ? ("sent" as const) : ("duplicate" as const), messages: msgs.length, deliveries };
}
