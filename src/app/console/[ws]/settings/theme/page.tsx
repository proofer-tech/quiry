import { redirectToSite } from "@/lib/settings/sites";

// 옛 주소(테마): 첫 사이트의 디자인 탭으로 넘긴다. 옛 화면 코드는 Legacy.tsx 에 두고 탭 티켓들이 옮겨 간다
export default async function Old({ params }: { params: Promise<{ ws: string }> }) {
  await redirectToSite((await params).ws, "/design");
}
