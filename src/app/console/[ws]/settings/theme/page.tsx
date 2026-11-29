import { redirect } from "next/navigation";

// 옛 주소(테마): 워크스페이스 디자인으로 넘긴다
export default async function Old({ params }: { params: Promise<{ ws: string }> }) {
  redirect(`/console/${(await params).ws}/settings/design`);
}
