import { ConsolePlace } from "../../place";
export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ ws: string; site: string }> }) {
  const { ws, site } = await params;
  return ConsolePlace(`/${encodeURIComponent(ws)}/${encodeURIComponent(site)}`, "설문 목록");
}
