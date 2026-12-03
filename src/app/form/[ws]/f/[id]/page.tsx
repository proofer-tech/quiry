import { ConsolePlace } from "../../../place";
export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  return ConsolePlace(`/${encodeURIComponent(ws)}/f/${encodeURIComponent(id)}`, "설문 편집");
}
