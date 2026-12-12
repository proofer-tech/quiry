import { permanentRedirect } from "next/navigation";

// 옛 사이트별 탭 주소: 문의 설정의 사이트별 화면(/settings/s/[site])으로 넘긴다
export default async function Old({ params }: { params: Promise<{ ws: string; site: string; id: string }> }) {
  const { ws, site, id } = await params;
  permanentRedirect(`/console/${ws}/settings/s/${site}/notifications/webhooks/${id}`);
}
