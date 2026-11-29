import ManualPage, { manualMetadata, manualSlug } from "@/components/manual/ManualPage";

// 매뉴얼 한국어 주소. 원고는 src/manual/*.ko.md
type P = { params: Promise<{ slug?: string[] }> };
export const generateMetadata = async ({ params }: P) => manualMetadata("ko", manualSlug((await params).slug));
export default async function Page({ params }: P) { return <ManualPage locale="ko" slug={manualSlug((await params).slug)} />; }
