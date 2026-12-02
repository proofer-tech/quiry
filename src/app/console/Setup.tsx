"use client";
import { useEffect, useState } from "react";
import { widgetSeen } from "./actions";
import { t, type Locale } from "@/lib/i18n";
import { useCopy } from "@/hooks/useCopy";
import { trackEvent } from "@/components/track";

// 첫 설치: AI 에게 부탁 / 코드로 넣기. 위젯 config 가 처음 요청되면 "붙었어요"로 바뀌고 문의함으로 가는 버튼이 눈에 띈다
export default function Setup({ locale, ws, widget, host, code, inbox }: { locale: Locale; ws: string; widget: string; host: string; code: string; inbox: string }) {
  const [tab, setTab] = useState<"ai" | "code">("ai");
  const [seen, setSeen] = useState(false);
  const { copied, copy } = useCopy();
  const T = (k: string) => t(locale, k);
  useEffect(() => {
    if (seen) return;
    const id = setInterval(() => { void widgetSeen(ws, widget).then((v) => v && setSeen(true)).catch(() => null); }, 3000);
    return () => clearInterval(id);
  }, [seen, ws, widget]);
  const prompt = `quiry.me/docs${T("landing.install.prompt1")}${ws}${T("landing.install.prompt2")}${widget}${T("landing.install.prompt3")}`;
  return (
    <>
      <div className="ctabs" role="tablist" aria-label={T("landing.install.tabs")}>
        <button type="button" role="tab" id="su-t-ai" aria-selected={tab === "ai"} aria-controls="su-p" tabIndex={tab === "ai" ? 0 : -1} onClick={() => setTab("ai")}>{T("landing.install.tabAi")}</button>
        <button type="button" role="tab" id="su-t-code" aria-selected={tab === "code"} aria-controls="su-p" tabIndex={tab === "code" ? 0 : -1} onClick={() => setTab("code")}>{T("landing.install.tabCode")}</button>
      </div>
      <div className={`code stack is-${tab}`} role="tabpanel" id="su-p" aria-labelledby={tab === "ai" ? "su-t-ai" : "su-t-code"}>
        <button type="button" className="copy" onClick={() => { if (tab === "ai") trackEvent({ name: "prompt_copy", spot: "console-setup" }); copy(tab === "ai" ? prompt : code); }}>{copied !== null ? T("landing.install.copied") : T("landing.install.copy")}</button>
        <span className="pane" aria-hidden={tab !== "ai"}><span className="k">quiry.me/docs</span>{T("landing.install.prompt1")}<span className="s">{ws}</span>{T("landing.install.prompt2")}<span className="s">{widget}</span>{T("landing.install.prompt3")}</span><pre className="pane" aria-hidden={tab !== "code"}>{code}</pre>
      </div>
      <div className={`wait${seen ? " on" : ""}`} role="status"><i aria-hidden="true" />{seen ? T("console.start.seen") : t(locale, "console.start.waiting", { host })}</div>
      <div className="acts"><a className="lk" href={inbox}>{T("console.start.later")}</a><a className="btn" href={inbox}>{T("console.start.toInbox")}</a></div>
    </>
  );
}
