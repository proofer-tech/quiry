import { redirect } from "next/navigation";
import CHome from "../page";
import NewInquiry from "../NewSheet";
import { appCtx, initialOf, toneOf } from "../data";
import { newSheet } from "@/lib/customer-inbox";

export { generateMetadata } from "../page";

export const dynamic = "force-dynamic";

// manifest 바로가기 /c/new: 문의함 위에 "어디에 문의할까요?" 시트가 열린 채로 뜬다. 로그아웃이면 /c(로그인)
export default async function CNew() {
  const { s, L } = await appCtx();
  if (!s) redirect("/c");
  const items = (await newSheet(s)).map((d) => ({ id: d.site_id, href: `/c/${d.slug}`, name: d.name, initial: initialOf(d.name), tone: toneOf(d.site_id), favicon: d.favicon_url, open: d.open_now, recent: d.recent }));
  return <>{await CHome({ searchParams: Promise.resolve({}) })}<NewInquiry L={L} items={items} defaultOpen /></>;
}
