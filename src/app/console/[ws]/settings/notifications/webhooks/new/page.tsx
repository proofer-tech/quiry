import { redirect } from "next/navigation";

// 웹훅은 전체 설정으로 옮겼다. 옛 주소는 거기로 넘긴다.
export default async function Old({ params }: { params: Promise<{ ws: string }> }) {
  redirect(`/console/${(await params).ws}/settings/webhooks/new`);
}
