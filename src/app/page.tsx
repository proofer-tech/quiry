import { cookies, headers } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";

export default async function Home() {
  const c = (await cookies()).get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "80px 20px", fontFamily: "LINESeedKR, -apple-system, sans-serif" }}>
      <img src="/brand/quiry-wordmark.svg" alt="quiry" width={140} height={50} style={{ width: 140, height: "auto", display: "block" }} />
      <p style={{ color: "#5B6172", marginTop: 20 }}><a href="/console">{t(locale, "console.login.title")}</a></p>
    </main>
  );
}
