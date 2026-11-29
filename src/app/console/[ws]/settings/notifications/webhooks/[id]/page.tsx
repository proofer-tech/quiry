import { notFound } from "next/navigation";
import { redirectToSite } from "@/lib/settings/sites";

// 옛 주소(웹훅 편집): 첫 사이트의 알림 탭 아래로 넘긴다
export default async function Old({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  await redirectToSite(ws, `/notifications/webhooks/${id}`);
}
