import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import { t, type Locale } from "@/lib/i18n";
import LinkWordmark from "./LinkWordmark";
import "@/styles/q-base.css";
import "./link-visit.css";

// 방문자 화면 틀(시안 LinkGo, LinkGoDesktop, LinkGone): quiry 에러 화면과 같은 장면(색 판, 동물 스티커, 실, 워드마크).
// 장면은 휴대폰 342x196, 컴퓨터 560x300 판을 같은 비율 좌표로 그린다. 실은 가는 중(go)이면 이어지고, 멈춘 링크(gone)면 끊긴다.
export default function LinkVisit({ L, kind, icon, children }: { L: Locale; kind: "go" | "gone"; icon: string; children: React.ReactNode }) {
  const go = kind === "go";
  return (
    <div className={`lv lv-${kind}`} lang={L}>
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <header className="lv-top">
        <a className="lv-wm" href="/" aria-label={t(L, "link.go.wordmark")}><LinkWordmark /></a>
        <a className="lv-cta" href="/">{t(L, "link.go.makeFreeLink")}</a>
      </header>
      <main className="lv-main">
        <div className="lv-scn" aria-hidden="true">
          <svg className="lv-th" viewBox="0 0 342 196" preserveAspectRatio="none" aria-hidden="true">
            {go ? <>
              <path d="M 120 98 C 144 61 159 67 172 98" className="on" />
              <path d="M 172 98 C 184 129 199 135 224 98" className="on dash" />
              <circle cx="172" cy="98" r="5.5" />
            </> : <>
              <path d="M 120 98 C 144 61 141 74 161 98" className="on cut" />
              <path d="M 183 103 C 202 129 199 129 224 98" className="off dash" />
            </>}
          </svg>
          <span className="lv-stk"><img src={go ? "/avatars/fox.webp" : "/avatars/penguin.webp"} alt="" /></span>
          <span className="lv-tile"><img src={icon} alt="" /></span>
        </div>
        {children}
      </main>
      <footer className="lv-made"><span>{t(L, "link.go.made")}</span><a href="/">{t(L, "link.go.makeFree")}</a></footer>
    </div>
  );
}
