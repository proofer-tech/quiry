import Link from "next/link";
import { t, tn, type Locale } from "@/lib/i18n";
import type { ContactCard } from "@/lib/console-data";
import Avatar from "../console/Avatar";
import Icon from "../console/Icon";
import { fmtShort } from "../console/fmt";

const STATUS: Record<string, string> = { open: "console.common.status.open", snoozed: "console.common.status.snoozed", closed: "console.common.status.closed" };

// lead 모듈이 제공하는 고객 요약 카드 안쪽(시안 CmpContactCard). 이름 위에 올렸을 때 뜨는 상자는 console/ContactLink 가 띄우고 내용은 여기서 그린다.
// card: null 은 불러오는 중, "error" 는 실패.
export default function CmpContactCard({ card, href, locale }: { card: ContactCard | "error" | null; href: string; locale: Locale }) {
  return (
    <>
          {card === null ? <p className="q-muted">{t(locale, "console.contactCard.loading")}</p>
            : card === "error" ? <p className="q-muted">{t(locale, "console.contactCard.failed")}</p>
            : card.locked ? <p className="q-cc-lock"><Icon name="lock" />{t(locale, "console.contactCard.locked")}</p>
            : (
              <>
                <div className="q-cc-head">
                  <Avatar who={card.avatar} label={card.label} size="lg" />
                  <div className="q-cc-id">
                    <Link href={href} className="q-clink q-cc-name">{card.label}</Link>
                    {card.email?.verified && <span className="q-cc-ok">{t(locale, "console.conversation.emailVerified")}</span>}
                  </div>
                </div>
                <dl className="q-cc-dl">
                  {card.email && <><dt>{t(locale, "console.contactCard.email")}</dt><dd>{card.email.display}</dd></>}
                  {card.sites.length > 0 && <><dt>{t(locale, "console.contactCard.site")}</dt><dd>{card.sites.join(", ")}</dd></>}
                  {card.count > 0 && card.first_at && <><dt>{t(locale, "console.contactCard.inquiries")}</dt><dd>{tn(locale, "console.contactCard.summary", card.count, { date: fmtShort(card.first_at, locale) })}</dd></>}
                </dl>
                {card.last && (
                  <p className="q-cc-last">
                    <small>{t(locale, "console.contactCard.recent")} · {t(locale, STATUS[card.last.status] ?? STATUS.open)} · {fmtShort(card.last.at, locale)}</small>
                    {card.last.preview && <span>{card.last.preview}</span>}
                  </p>
                )}
              </>
            )}
          {card !== "error" && card !== null && <Link href={href} className="q-cc-go">{t(locale, "console.contactCard.view")}<Icon name="chevronRight" /></Link>}
    </>
  );
}
