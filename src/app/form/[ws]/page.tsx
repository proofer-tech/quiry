import { formConsoleTitle } from "@/lib/form-meta";
import { redirect, notFound } from "next/navigation";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { formSites } from "@/lib/forms-data";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }) {
  const p = await params;
  return formConsoleTitle(p.ws, "forms");
}

export const dynamic = "force-dynamic";

// /:ws 는 첫 사이트의 설문 목록으로 보낸다
export default async function Page({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/${ws}`)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  const first = (await formSites(ctx))[0];
  if (!first) notFound();
  redirect(`/${ctx.workspace.slug}/${first.key}`);
}
