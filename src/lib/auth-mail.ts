import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { esc, mailLayout, sendMail, quiryBrand } from "./mail";
import { DEFAULT_LOCALE, isLocale, t, type Locale } from "./i18n";

// Supabase Auth Send Email Hook(Standard Webhooks) 서명 검증. 비밀 값은 `v1,whsec_<base64>`.
// ponytail: 키 하나만 받는다. 로테이션 중 두 키를 받으려면 비밀 값을 공백으로 나눠 반복한다.
export function verifyHook(raw: string, h: { id: string | null; ts: string | null; sig: string | null }, secret: string, now = Date.now()) {
  if (!h.id || !h.ts || !h.sig || !secret) return false;
  const ts = Number(h.ts);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > 300) return false;
  const key = Buffer.from(secret.replace(/^v1,/, "").replace(/^whsec_/, ""), "base64");
  const want = createHmac("sha256", key).update(`${h.id}.${h.ts}.${raw}`).digest();
  return h.sig.split(" ").some((p) => {
    const [v, s] = p.split(",");
    const got = Buffer.from(s ?? "", "base64");
    return v === "v1" && got.length === want.length && timingSafeEqual(got, want);
  });
}

export type HookBody = {
  user: { email: string; new_email?: string; user_metadata?: Record<string, unknown> };
  email_data: {
    token?: string; token_hash?: string; redirect_to?: string; email_action_type: string; site_url?: string;
    token_new?: string; token_hash_new?: string;
  };
};

const verifyUrl = (hash: string, type: string, redirect: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/verify?token=${encodeURIComponent(hash)}&type=${encodeURIComponent(type)}&redirect_to=${encodeURIComponent(redirect)}`;

// 보낼 메일 목록. 쓰지 않는 종류는 빈 배열이다.
export function planAuthMails(b: HookBody) {
  const { user, email_data: d } = b;
  const lv = user.user_metadata?.locale;
  const L: Locale = isLocale(lv) ? lv : DEFAULT_LOCALE;
  const red = d.redirect_to || d.site_url || "";
  const kind = d.email_action_type;
  const mk = (to: string, k: "login" | "change" | "invite" | "reauth", p: { hash?: string; code?: string }, vars: Record<string, string>) => {
    const A = (s: string, extra?: Record<string, string>) => t(L, `mail.auth.${k}${s}`, { ...vars, ...extra });
    const url = p.hash ? verifyUrl(p.hash, kind, red) : "";
    const hasHint = k !== "invite";
    const html = mailLayout({
      brand: quiryBrand(), preheader: k === "login" || k === "change" ? A("Preheader") : A("Title"), title: A("Title"),
      body: `<p style="margin:0">${esc(A("Body"))}</p>`, hint: hasHint ? A("Hint") : undefined,
      button: url ? { label: A("Button"), url } : undefined, footNote: k === "invite" ? A("Title") : A("Foot"),
    }, L);
    const text = [A("Title"), A("Body"), url, hasHint ? A("Hint") : ""].filter(Boolean).join("\n\n");
    return { to, subject: A("Subject"), html, text, locale: L };
  };
  const email = user.email, code = d.token ?? "";
  switch (kind) {
    case "magiclink": case "signup": case "recovery":
      return [mk(email, "login", { hash: d.token_hash }, { email })];
    case "invite": return [mk(email, "invite", { hash: d.token_hash }, { email })];
    case "reauthentication": return [mk(email, "reauth", { code }, { code })];
    case "email_change": {
      const v = { email, newEmail: user.new_email ?? "" };
      // secure email change: 현재 주소와 새 주소에 각각 다른 token 이 간다. 한쪽만 있으면 그 주소로만 보낸다.
      const out = [];
      if (d.token_hash_new && d.token_hash) {
        out.push(mk(email, "change", { hash: d.token_hash_new }, v), mk(user.new_email ?? email, "change", { hash: d.token_hash }, v));
      } else out.push(mk(user.new_email ?? email, "change", { hash: d.token_hash ?? d.token_hash_new }, v));
      return out;
    }
    default: return [];
  }
}
export const sendAuthMails = (b: HookBody) => Promise.all(planAuthMails(b).map((m) => sendMail(m)));
