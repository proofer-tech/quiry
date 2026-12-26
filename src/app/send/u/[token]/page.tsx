import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { t, pickLocale } from "@/lib/i18n";
import { recipientInfo, unsubscribe } from "@/lib/send-data";
import { mergeTheme, themeCss } from "@/lib/theme";
import "@/styles/q-base.css";
import "../../send.css";
import LkIcon from "@/app/link/LkIcon";
import { UnsubForm } from "./UndoButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: t("ko", "send.title.brand") }, robots: { index: false, follow: false } };

// 메일의 수신 거부 링크(시안 ConsentUnsubChoice): 로그인 없이 "수신 거부"를 한 번 누르면 이 메일을 보낸 사이트의 광고 수신만 거부한다.
// 문의 답변 알림 메일은 계속 간다. 옛 링크(/u/<토큰>)도 같은 주소로 동작하고, 메일 앱의 원클릭 거부는 POST /api/send/unsub 가 받는다.
const kst = (iso: string) => new Date(iso).toLocaleDateString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" }).replace(/\.\s*$/, "");

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const L = pickLocale((await headers()).get("accept-language"));
  if (token === "preview") return <Shell L={L} workspace="quiry" email="" preview />;
  const info = await recipientInfo(token);
  if (!info) notFound();
  return <Shell L={L} workspace={info.workspace} email={info.email} token={token} sender={info.sender} offAt={info.off ? (info.offAt ? kst(info.offAt) : "-") : null} />;
}

function Shell({ L, workspace, email, token, sender, preview, offAt }: { L: "ko" | "en"; workspace: string; email: string; token?: string; sender?: { company?: string }; preview?: boolean; offAt?: string | null }) {
  const labels = {
    submit: t(L, "send.unsub.submit"), note: t(L, "send.unsub.note"), undo: t(L, "send.unsub.undo"), undone: t(L, "send.unsub.undone"),
    done: t(L, "send.unsub.done", { workspace }), // {date} 는 클라이언트가 채운다(함수는 클라이언트 컴포넌트에 넘기지 못한다)
  };
  return (
    <div className="sd-console sd-unsub">
      <style dangerouslySetInnerHTML={{ __html: themeCss(mergeTheme({}), ":root") }} />
      <main className="sd-un-card">
        <span className="sd-ic" aria-hidden="true"><LkIcon name="globe" /></span>
        <h1>{t(L, "send.unsub.title", { workspace })}</h1>
        <p>{preview ? t(L, "send.unsub.preview") : t(L, "send.unsub.body", { email, workspace })}</p>
        {token && <UnsubForm token={token} initialAt={offAt ?? null} L={labels} />}
        <small>{t(L, "send.unsub.foot")}{sender?.company ? ` · ${sender.company}` : ""}</small>
      </main>
    </div>
  );
}
