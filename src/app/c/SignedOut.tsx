import { t, type Locale } from "@/lib/i18n";
import { privacyOn, termsOn } from "@/lib/legal-data-public";
import SignInForm from "./SignInForm";
import "./signin.css";

const KEYS = ["headA", "headB", "email", "emailPh", "send", "terms", "privacy", "back", "verifyA", "verifyB", "sentTo", "codeLabel", "digit", "valid", "resend", "resent", "login", "spam", "retype",
  "err.invalid_email", "err.too_many_codes", "err.code_expired", "err.code_mismatch", "err.too_many_attempts", "err.generic"] as const;
const DECO: { n: 1 | 2 | 3; css: string; svc: string; bub: string; bg: string }[] = [
  { n: 1, bg: "#344FE0", css: "--r:-6deg;left:24px;top:14px;width:56px;height:56px;font-size:22px", svc: "", bub: "left:72px;top:30px" },
  { n: 2, bg: "#0B1020", css: "--r:7deg;right:22px;top:112px;width:50px;height:50px;font-size:20px", svc: "", bub: "right:62px;top:128px" },
  { n: 3, bg: "#2C7A47", css: "--r:-4deg;left:30px;top:222px;width:46px;height:46px;font-size:18px", svc: "", bub: "left:68px;top:232px" },
];
const css = (s: string) => Object.fromEntries(s.split(";").map((x) => x.split(":") as [string, string]).map(([k, v]) => [k.startsWith("--") ? k : k.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v]));

// 로그아웃 상태의 /c/ 와 보호된 화면(/c/services, /c/me): 하단 탭 없이 이메일 로그인과 코드 입력 화면을 보여 준다
export default async function SignedOut({ L }: { L: Locale }) {
  const [tOn, pOn] = await Promise.all([termsOn(), privacyOn()]);
  const s = Object.fromEntries(KEYS.map((k) => [k, t(L, `app.signin.${k}`)]));
  return (
    <div className="cs">
      <SignInForm s={s} L={L}
        deco={<div className="cs-deco" aria-hidden="true">
          {DECO.map((d) => (
            <span key={d.n}>
              <span className="svc" style={{ ...css(d.css), background: d.bg } as React.CSSProperties}>{[...t(L, `app.signin.deco${d.n}Who`)][0].toUpperCase()}</span>
              <p className="bub team" style={{ ...css(d.bub), whiteSpace: "nowrap" }}><span className="who">{t(L, `app.signin.deco${d.n}Who`)}</span>{t(L, `app.signin.deco${d.n}`)}</p>
            </span>
          ))}
        </div>}
        legal={<>{tOn && <a href="/terms">{s.terms}</a>}{pOn && <a href="/privacy">{s.privacy}</a>}</>} />
    </div>
  );
}
