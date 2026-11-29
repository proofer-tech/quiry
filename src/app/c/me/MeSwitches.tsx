"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const b64ToBytes = (b64: string) => {
  const raw = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const post = (op: string, body: object = {}) => fetch(`/api/c/${op}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const swReg = () => navigator.serviceWorker.getRegistration("/c/");

type Tx = { title: string; app: string; email: string; denied: string; unsupported: string; fail: string };

// 알림 스위치. 앱 알림은 이 기기의 웹 푸시 구독(권한은 켤 때만 묻는다), 이메일 알림은 계정 설정
export default function MeSwitches({ vapid, push, emailNotify, tx }: { vapid: string; push: boolean; emailNotify: boolean; tx: Tx }) {
  const [app, setApp] = useState(push);
  const [mail, setMail] = useState(emailNotify);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [can, setCan] = useState(true);
  useEffect(() => {
    if (!vapid || !("serviceWorker" in navigator) || !("PushManager" in window)) { setCan(false); setNote(tx.unsupported); return; }
    // 서버에 구독이 있어도 이 브라우저 구독이 없으면 꺼진 것으로 본다
    swReg().then((r) => r?.pushManager.getSubscription()).then((s) => setApp((v) => v && !!s)).catch(() => {});
  }, [vapid, tx.unsupported]);

  async function toggleApp(on: boolean) {
    setBusy(true); setNote("");
    try {
      if (on) {
        if ((await Notification.requestPermission()) !== "granted") { setNote(tx.denied); return; }
        await navigator.serviceWorker.register("/c/sw.js", { scope: "/c/" });
        const reg = await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vapid) }));
        if (!(await post("push-sub", { subscription: sub.toJSON() })).ok) throw new Error("save");
        setApp(true);
      } else {
        await (await swReg())?.pushManager.getSubscription().then((s) => s?.unsubscribe());
        await post("push-unsub");
        setApp(false);
      }
    } catch { setNote(tx.fail); } finally { setBusy(false); }
  }
  async function toggleMail(on: boolean) {
    setMail(on);
    if (!(await post("email-notify", { on })).ok) { setMail(!on); setNote(tx.fail); }
  }
  return (
    <section className="qw-sec" aria-labelledby="me-noti">
      <h2 id="me-noti">{tx.title}</h2>
      <div className="qw-card">
        <label className="qw-item"><span className="v"><span>{tx.app}</span></span>
          <span className="qw-switch"><input type="checkbox" role="switch" checked={app} disabled={busy || !can} onChange={(e) => toggleApp(e.target.checked)} /><span /></span></label>
        <label className="qw-item"><span className="v"><span>{tx.email}</span></span>
          <span className="qw-switch"><input type="checkbox" role="switch" checked={mail} onChange={(e) => toggleMail(e.target.checked)} /><span /></span></label>
      </div>
      {note && <p className="qw-note" role="status">{note}</p>}
    </section>
  );
}

// 로그아웃: 이 브라우저 푸시 구독을 해지하고 서버가 세션과 구독 기록, 쿠키를 지운다. 끝나면 /c 는 로그인 화면이다
export function LogoutButton({ label }: { label: string }) {
  const router = useRouter();
  async function out() {
    try { await (await swReg())?.pushManager.getSubscription().then((s) => s?.unsubscribe()); } catch {}
    await post("logout");
    router.replace("/c"); router.refresh();
  }
  return <button type="button" className="qw-out" onClick={out}>{label}</button>;
}
