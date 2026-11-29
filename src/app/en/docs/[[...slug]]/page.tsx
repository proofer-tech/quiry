import ManualPage, { manualMetadata, manualSlug } from "@/components/manual/ManualPage";

// 매뉴얼 영어 주소. 원고는 src/manual/*.en.md
type P = { params: Promise<{ slug?: string[] }> };
export const generateMetadata = async ({ params }: P) => manualMetadata("en", manualSlug((await params).slug));
export default async function Page({ params }: P) { return <ManualPage locale="en" slug={manualSlug((await params).slug)} />; }
