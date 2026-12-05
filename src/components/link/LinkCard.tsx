import { t, type Locale } from "@/lib/i18n";
import "./link.css";

// 링크 카드(시안 CmpLinkCard). 고객 활동의 '링크로 들어옴'에 쓴다. 값은 link 에서 그때그때 읽은 것(contact-link-activity.ts)
export type LinkCardView = { name: string; href: string | null; gone: boolean; source: string; dest: string; utm: string; device: string };

export default function LinkCard({ card, locale }: { card: LinkCardView; locale: Locale }) {
  const T = (k: string) => t(locale, k);
  return (
    <div className={card.gone ? "qlk-card gone" : "qlk-card"}>
      <div className="qlk-card-h">
        <b title={card.name}>{card.name}</b>
        {card.gone ? <span className="gone">{T("link.deleted")}</span> : card.href && <a href={card.href}>{T("link.card.view")}</a>}
      </div>
      <dl>
        <div><dt>{T("link.card.source")}</dt><dd title={card.source}>{card.source}</dd></div>
        <div><dt>{T("link.card.dest")}</dt><dd title={card.dest}>{card.dest}</dd></div>
        <div><dt>{T("link.card.utm")}</dt><dd title={card.utm}><code>{card.utm || "-"}</code></dd></div>
        <div><dt>{T("link.card.device")}</dt><dd title={card.device}>{card.device || "-"}</dd></div>
      </dl>
    </div>
  );
}
