import "server-only";
import { t, type Locale } from "./i18n";
import { db, must, readIn } from "./db";
import { linkBaseUrl } from "./base-url";
import { readLinkCards } from "./link-data";
import type { LinkCardView } from "@/components/link/LinkCard";

// 고객 활동의 '링크로 들어옴'(시안 ContactActivityLink). 이벤트 contact.attributed 에는 link_id, click_id 만 믿고
// 링크 이름, 도착 주소는 readLinkCards 로, 기기와 지역은 클릭 줄에서 그때그때 읽는다(quiry.me 에 복사해 두지 않는다).
export type AttribEvent = { created_at: string; payload: Record<string, unknown> | null };
export type LinkActivity = {
  at: string; first: boolean; card: LinkCardView | null; // card 가 null 이면 한 줄(첫 방문)
  text: string; sub: string; name: string; dest: string; linkId: string;
};

const s = (v: unknown) => (typeof v === "string" ? v : "");
export const hostPath = (u: string) => { try { const x = new URL(u); return x.host + x.pathname; } catch { return u; } };

export async function linkActivities(wsId: string, wsSlug: string, events: AttribEvent[], L: Locale): Promise<LinkActivity[]> {
  const evs = events.filter((e) => s(e.payload?.link_id) && s(e.payload?.click_id));
  if (!evs.length) return [];
  const linkIds = evs.map((e) => s(e.payload!.link_id)), clickIds = evs.map((e) => s(e.payload!.click_id));
  const [cards, clicks] = await Promise.all([
    readLinkCards(wsId, linkIds),
    readIn<{ id: string; os: string | null; browser: string | null; region: string | null }>(clickIds, (p) => db().from("link_clicks").select("id,os,browser,region").eq("workspace_id", wsId).in("id", p), ["id"]),
  ]);
  const clickOf = new Map(clicks.map((c) => [c.id, c]));
  const browser = (b: string | null) => (b === "in-app" ? t(L, "link.browser.inApp") : b === "Samsung Internet" ? t(L, "link.browser.samsung") : b);
  // 같은 연결(같은 시각)에 마지막 클릭이 따로 있으면 첫 방문은 한 줄로, 없으면 첫 방문에도 카드를 붙인다
  const lastAt = new Set(evs.filter((e) => e.payload!.touch === "last").map((e) => e.created_at));
  return evs.map((e) => {
    const p = e.payload!;
    const card = cards.get(s(p.link_id));
    const click = clickOf.get(s(p.click_id));
    const first = p.touch === "first";
    const name = card?.name ?? t(L, "link.deleted");
    const dest = card ? hostPath(card.target_url) : "";
    const utmObj = (p.utm && typeof p.utm === "object" ? p.utm : {}) as Record<string, string>;
    const utmSrc = Object.keys(utmObj).length ? utmObj : Object.fromEntries(card?.params ?? []);
    const utm = ["utm_source", "utm_medium", "utm_campaign"].map((k) => utmSrc[k]).filter(Boolean).join(" · ");
    const source = s(p.referrer_domain) || (p.qr ? t(L, "link.card.qr") : t(L, "link.card.direct"));
    const view: LinkCardView = {
      name, gone: !card || card.deleted, href: card ? `${linkBaseUrl()}/console/${wsSlug}/links/${card.id}` : null,
      source, dest, utm, device: click ? [click.os, browser(click.browser), click.region].filter(Boolean).join(" · ") : "",
    };
    const compact = first && lastAt.has(e.created_at);
    return {
      at: s(p.clicked_at) || e.created_at, first, linkId: s(p.link_id), name, dest,
      card: compact ? null : view,
      text: first ? t(L, "link.card.cameTouch", { touch: t(L, "link.touch.first") }) : t(L, "link.card.came"),
      sub: compact ? [name, p.qr ? t(L, "link.card.qr") : "", dest].filter(Boolean).join(" · ") : name,
    };
  });
}
