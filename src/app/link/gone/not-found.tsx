import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { linkBaseUrl } from "@/lib/base-url";
import LinkVisit from "@/components/link/LinkVisit";
import { GLOBE } from "@/components/link/LinkWordmark";

export const metadata: Metadata = { title: { absolute: "quiry link" }, robots: { index: false, follow: false } };

// 멈춘 링크, 지운 링크, 없는 링크는 같은 화면(이유를 밝히지 않는다, 시안 LinkGone). 주소 칩에 그 짧은 주소
export default async function LinkGone() {
  const h = await headers();
  const ck = (await cookies()).get("q_locale")?.value;
  const L = isLocale(ck) ? ck : anonLocale(h.get("accept-language"));
  const hash = (h.get("x-link-hash") ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 12);
  const host = linkBaseUrl().replace(/^https?:\/\//, "");
  return (
    <LinkVisit L={L} kind="gone" icon={GLOBE}>
      <h1>{t(L, "link.gone.title")}</h1>
      {hash && <span className="lv-host">{host}/{hash}</span>}
      <p className="lv-note">{t(L, "link.gone.body")}</p>
      <a className="lv-go-btn line" href="/">{t(L, "link.gone.learn")}</a>
    </LinkVisit>
  );
}
