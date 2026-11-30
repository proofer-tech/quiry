import NewInquiry from "./NewSheet";
import { initialOf, toneOf } from "./data";
import { newSheet } from "@/lib/customer-inbox";
import { t, type Locale } from "@/lib/i18n";
import type { CustomerSessionLike } from "@/lib/customer-core";

// 문의함, 서비스, 내 정보 오른쪽 아래의 "새 문의" 버튼. 누르면 "어디에 문의할까요?" 시트가 열린다
export default async function NewFab({ s, L }: { s: CustomerSessionLike; L: Locale }) {
  const items = (await newSheet(s)).map((d) => ({ id: d.site_id, href: `/c/${d.slug}`, name: d.name, initial: initialOf(d.name), tone: toneOf(d.site_id), favicon: d.favicon_url, open: d.open_now, recent: d.recent }));
  return (
    <NewInquiry L={L} items={items} className="qw-btn qw-nfab"
      trigger={<><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{t(L, "widget.home.newConversation")}</>} />
  );
}
