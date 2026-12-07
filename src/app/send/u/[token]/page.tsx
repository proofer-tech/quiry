import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { t, pickLocale } from "@/lib/i18n";
import { recipientInfo, unsubscribe } from "@/lib/send-data";
import { mergeTheme, themeCss } from "@/lib/theme";
import "@/styles/q-base.css";
import "../../send.css";
import { UndoButton } from "./UndoButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: t("ko", "send.title.brand"), robots: { index: false, follow: false } };

// 메일의 수신 거부 링크(시안 NewsUnsub): 로그인 없이 한 번 눌러 바로 끝난다. 고객의 "센드 메일 받기" 값을 끈다.
// 문의 답변 알림 메일은 이 값과 상관없이 계속 간다. 메일 보안 검사가 링크를 미리 열어도 "다시 받을게요"로 되돌릴 수 있다.
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const L = pickLocale((await headers()).get("accept-language"));
  if (token === "preview") return <Shell L={L} workspace="quiry" email="" preview />;
  const before = await recipientInfo(token);
  if (!before) notFound();
  if (!before.off) await unsubscribe(token, true);
  const info = (await recipientInfo(token)) ?? before;
  return <Shell L={L} workspace={info.workspace} email={info.email} token={token} sender={info.sender} />;
}

function Shell({ L, workspace, email, token, sender, preview }: { L: "ko" | "en"; workspace: string; email: string; token?: string; sender?: { company?: string }; preview?: boolean }) {
  return (
    <div className="sd-console sd-unsub">
      <style dangerouslySetInnerHTML={{ __html: themeCss(mergeTheme({}), ":root") }} />
      <main className="sd-un-card">
        <b className="sd-un-brand">{workspace}</b>
        <h1>{t(L, "send.unsub.title")}</h1>
        <p>{preview ? t(L, "send.unsub.preview") : t(L, "send.unsub.body", { email, workspace })}</p>
        {token && <UndoButton token={token} label={t(L, "send.unsub.undo")} done={t(L, "send.unsub.undone")} />}
        <small>{t(L, "send.unsub.foot")}{sender?.company ? ` · ${sender.company}` : ""}</small>
      </main>
    </div>
  );
}
