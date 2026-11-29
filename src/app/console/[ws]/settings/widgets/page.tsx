import { redirectToSite } from "@/lib/settings/sites";

// 옛 주소(위젯과 설치): 첫 사이트의 설치 탭으로 넘긴다. 옛 화면 코드는 Legacy.tsx 에 두고 탭 티켓들이 옮겨 간다
export default async function Old({ params }: { params: Promise<{ ws: string }> }) {
  await redirectToSite((await params).ws, "/install");
}
