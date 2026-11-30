import { redirect } from "next/navigation";
import { appCtx } from "../data";
import { buildInbox } from "@/lib/customer-core";
import { getLastSeen, loadAccount } from "@/lib/customer-inbox";

export const dynamic = "force-dynamic";

// manifest 바로가기 /c/last: 마지막으로 본 문의로. 기록이 없거나 더 볼 수 없는 문의면 문의함으로 간다
export default async function CLast() {
  const { s } = await appCtx();
  if (!s) redirect("/c");
  const id = await getLastSeen(s);
  const { convs, sites } = await loadAccount(s);
  const c = id ? buildInbox(convs, sites).find((x) => x.id === id) : null;
  redirect(c ? `/c/${c.site_slug}/${c.id}` : "/c");
}
