import { redirectToSite } from "@/lib/settings/sites";

// 옛 주소(웹훅 추가): 첫 사이트의 알림 탭 아래로 넘긴다
export default async function Old({ params }: { params: Promise<{ ws: string }> }) {
  await redirectToSite((await params).ws, "/notifications/webhooks/new");
}
