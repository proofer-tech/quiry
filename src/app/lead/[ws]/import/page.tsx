import { permanentRedirect } from "next/navigation";
import { baseUrl } from "@/lib/base-url";

// 고객 설정은 설정 화면으로 옮겼다. 옛 주소는 거기로 넘긴다.
export default async function Old({ params }: { params: Promise<{ ws: string }> }) {
  permanentRedirect(`${baseUrl()}/console/${(await params).ws}/settings/app/lead/import?app=lead`);
}
