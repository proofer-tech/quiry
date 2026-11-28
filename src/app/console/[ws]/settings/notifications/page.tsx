import { requireAccount } from "@/lib/console-auth";
import { readSettings } from "@/lib/notify/core";
import { OPERATOR_TYPES, ensureDefaultSubscriptions, listAdapters, mySubscriptions } from "@/lib/notify/subscriptions";
import PushSubscribeButton from "@/components/notify/PushSubscribeButton";
import {
  addWebhook, addWebhookSubscription, removeSubscription, removeWebhook, saveEmailSubscription, saveRules, sendTest,
  toggleAdapter, updateSubscriptionTypes, updateWebhookUrl,
} from "./actions";
import "./notifications.css";

export const dynamic = "force-dynamic";

const KIND = { email: "메일", web_push: "웹 푸시", webhook: "웹훅", sms: "문자" } as Record<string, string>;
const AUD = { operator: "운영자", contact: "고객" } as Record<string, string>;

function Types({ selected, prefix = "type" }: { selected: string[]; prefix?: string }) {
  return (
    <span className="qn-types">
      {OPERATOR_TYPES.map((t) => (
        <label key={t.key}><input type="checkbox" name={`${prefix}:${t.key}`} defaultChecked={selected.includes(t.key)} /> {t.label}</label>
      ))}
    </span>
  );
}

// 알림 설정. 알림은 이벤트가 만들고, 여기서는 어디로 어떻게 받을지만 정한다
export default async function NotificationSettings({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ m?: string }> }) {
  const { ws } = await params;
  const { m } = await searchParams;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/notifications`);
  const canRules = ctx.can("notification.rule.manage");
  const canAdapters = ctx.can("notification.adapter.manage");
  const canSelf = ctx.can("notification.subscribe.self");
  if (canSelf) await ensureDefaultSubscriptions(ctx.workspace.id, ctx.account);

  const [adapters, subs] = await Promise.all([listAdapters(ctx.workspace.id), mySubscriptions(ctx.workspace.id, ctx.account.id)]);
  const s = readSettings(ctx.workspace.settings);
  const byId = new Map(adapters.map((a) => [a.id, a]));
  const emailAdapter = adapters.find((a) => a.kind === "email" && a.audience === "operator");
  const emailSub = subs.find((x) => x.adapter_id === emailAdapter?.id);
  const pushSubs = subs.filter((x) => byId.get(x.adapter_id)?.kind === "web_push");
  const hookSubs = subs.filter((x) => byId.get(x.adapter_id)?.kind === "webhook");
  const webhooks = adapters.filter((a) => a.kind === "webhook");

  return (
    <main className="qn">
      <h1>알림</h1>
      <p className="qn-sub">문의가 들어오거나 답장을 보내면 알림이 만들어집니다. 여기서는 그 알림을 어디로, 얼마나 자주 보낼지 정합니다.</p>
      {m && <p className="qn-flash">{m}</p>}

      {canRules && (
        <section className="qn-card">
          <h2>기본값</h2>
          <form action={saveRules.bind(null, ws)} className="qn-grid">
            <label>고객 답변 알림 대기 (초)<input type="number" name="delaySec" defaultValue={s.contact.delaySec} min={0} /><small>운영자가 답장한 뒤 이만큼 기다렸다가 묶어서 보냅니다</small></label>
            <label>고객 답변 알림 최소 간격 (초)<input type="number" name="minIntervalSec" defaultValue={s.contact.minIntervalSec} min={0} /><small>한 대화에 이 간격 안에서는 다시 보내지 않고 다음 알림에 묶습니다</small></label>
            <label>고객이 보고 있다고 볼 시간 (초)<input type="number" name="activeWindowSec" defaultValue={s.contact.activeWindowSec} min={15} /><small>위젯이 열려 있고 이 안에 활동이 있으면 보내지 않습니다</small></label>
            <label>운영자 알림 묶음 시간 (초)<input type="number" name="debounceSec" defaultValue={s.operator.debounceSec} min={0} /><small>한 대화의 고객 메시지를 이만큼 모아 한 번에 알립니다</small></label>
            <fieldset>
              <legend>고객 알림 채널</legend>
              <label><input type="checkbox" name="ch:email" defaultChecked={s.contact.channels.includes("email")} /> 메일</label>
              <label className="qn-off"><input type="checkbox" name="ch:sms" defaultChecked={s.contact.channels.includes("sms")} /> 문자 (준비 중, 켜도 보내지 않습니다)</label>
            </fieldset>
            <div><button className="qn-btn primary">저장</button></div>
          </form>
        </section>
      )}

      {canAdapters && (
        <section className="qn-card">
          <h2>채널</h2>
          <p className="qn-sub">전달 방법입니다. 끄면 그 방법으로는 아무것도 나가지 않습니다.</p>
          <table className="qn-table">
            <thead><tr><th>이름</th><th>방법</th><th>대상</th><th>상태</th><th /></tr></thead>
            <tbody>
              {adapters.map((a) => (
                <tr key={a.id}>
                  <td>{a.name}{a.kind === "webhook" && (
                    <details><summary>주소와 서명 비밀값</summary>
                      <form action={updateWebhookUrl.bind(null, ws, a.id)} className="qn-row">
                        <input name="url" defaultValue={String(a.config.url ?? "")} /><button className="qn-btn">바꾸기</button>
                      </form>
                      <code className="qn-secret">{String(a.config.secret ?? "")}</code>
                      <small>받는 쪽 검증: hex(HMAC-SHA256(비밀값, 본문)) 가 헤더 x-quiry-signature 와 같은지</small>
                    </details>
                  )}</td>
                  <td>{KIND[a.kind] ?? a.kind}{a.kind === "sms" && " (준비 중)"}</td>
                  <td>{AUD[a.audience]}</td>
                  <td>{a.enabled ? "켜짐" : "꺼짐"}</td>
                  <td className="qn-actions">
                    <form action={toggleAdapter.bind(null, ws, a.id, !a.enabled)}><button className="qn-btn">{a.enabled ? "끄기" : "켜기"}</button></form>
                    {a.kind === "webhook" && <form action={removeWebhook.bind(null, ws, a.id)}><button className="qn-btn danger">떼기</button></form>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <form action={addWebhook.bind(null, ws)} className="qn-row" style={{ marginTop: 12 }}>
            <input name="name" placeholder="이름 (예: 슬랙 #문의)" />
            <input name="url" placeholder="https://hooks.slack.com/... 또는 임의 URL" required />
            <button className="qn-btn primary">웹훅 붙이기</button>
          </form>
        </section>
      )}

      {canSelf && (
        <section className="qn-card">
          <h2>내 알림</h2>
          <h3>메일</h3>
          <form action={saveEmailSubscription.bind(null, ws)} className="qn-row wrap">
            <input name="email" type="email" defaultValue={String(emailSub?.target.email ?? ctx.account.email)} />
            <Types selected={emailSub?.notification_types ?? OPERATOR_TYPES.map((t) => t.key)} />
            <label><input type="checkbox" name="enabled" defaultChecked={emailSub?.enabled ?? true} /> 받기</label>
            <button className="qn-btn primary">저장</button>
          </form>

          <h3>웹 푸시</h3>
          <PushSubscribeButton ws={ws} vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
          {pushSubs.map((p) => (
            <form key={p.id} action={updateSubscriptionTypes.bind(null, ws, p.id)} className="qn-row wrap">
              <span className="qn-muted">{String((p.target as { label?: string }).label ?? "브라우저").slice(0, 60)}</span>
              <Types selected={p.notification_types} />
              <label><input type="checkbox" name="enabled" defaultChecked={p.enabled} /> 받기</label>
              <button className="qn-btn">저장</button>
              <button className="qn-btn danger" formAction={removeSubscription.bind(null, ws, p.id)}>지우기</button>
            </form>
          ))}

          <h3>웹훅</h3>
          {hookSubs.map((h) => (
            <form key={h.id} action={updateSubscriptionTypes.bind(null, ws, h.id)} className="qn-row wrap">
              <span>{byId.get(h.adapter_id)?.name}</span>
              <Types selected={h.notification_types} />
              <label><input type="checkbox" name="enabled" defaultChecked={h.enabled} /> 받기</label>
              <button className="qn-btn">저장</button>
              <button className="qn-btn danger" formAction={removeSubscription.bind(null, ws, h.id)}>지우기</button>
            </form>
          ))}
          {webhooks.length > 0 ? (
            <form action={addWebhookSubscription.bind(null, ws)} className="qn-row wrap">
              <select name="adapter_id">{webhooks.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
              <Types selected={OPERATOR_TYPES.map((t) => t.key)} />
              <button className="qn-btn">구독 추가</button>
            </form>
          ) : <p className="qn-muted">붙어 있는 웹훅이 없습니다.</p>}

          <form action={sendTest.bind(null, ws)} style={{ marginTop: 16 }}><button className="qn-btn">내 구독으로 시험 알림 보내기</button></form>
        </section>
      )}

      {!canRules && !canAdapters && !canSelf && <p className="qn-muted">알림 설정 권한이 없습니다.</p>}
    </main>
  );
}
