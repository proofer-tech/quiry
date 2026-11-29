import { redirect } from "next/navigation";

// 옛 주소(알림): 내 알림으로 넘긴다. 사이트 알림 설정은 사이트 > 알림 탭으로 간다. 옛 화면 코드는 Legacy.tsx 에 둔다
export default async function Old({ params }: { params: Promise<{ ws: string }> }) {
  redirect(`/console/${(await params).ws}/settings/me/notifications`);
}
