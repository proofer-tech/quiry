import { formConsoleTitle } from "@/lib/form-meta";
import { redirect, notFound } from "next/navigation";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { cookies } from "next/headers";
import { formSites } from "@/lib/forms-data";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }) {
  const p = await params;
  return formConsoleTitle(p.ws, "forms");
}

export const dynamic = "force-dynamic";

// /:ws 는 마지막으로 본 사이트(없으면 첫 사이트)의 설문 목록으로 보낸다
export default async function Page({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/console/${ws}`)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  const sites = await formSites(ctx);
  const saved = (await cookies()).get(`qf_site_${ws}`)?.value; // 마지막으로 본 사이트(SiteMark 가 남김). 없거나 사라진 사이트면 첫 사이트
  const first = sites.find((s) => s.key === saved) ?? sites[0];
  if (!first) notFound();
  redirect(`/console/${ctx.workspace.slug}/${first.key}`);
}
