import { permanentRedirect } from "next/navigation";
import { leadUrl } from "@/lib/base-url";

// 고객 화면은 lead.quiry.me 로 옮겼다. 예전 주소(북마크, 메일 링크)는 쿼리를 살려 새 주소로 보낸다.
export default async function OldContacts({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ws } = await params;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) for (const x of [v ?? []].flat()) q.append(k, x);
  permanentRedirect(`${leadUrl(ws)}${q.size ? `?${q}` : ""}`);
}
