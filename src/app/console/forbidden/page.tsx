import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { isLocale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { currentUser } from "@/lib/console-auth";
import { brandedMeta } from "@/lib/host-brand";
import { maskIdentity } from "@/lib/identity";
import { db } from "@/lib/db";
import ErrorScreen from "@/components/error/ErrorScreen";

export const dynamic = "force-dynamic";

// 화면과 같은 언어로 서비스 이름을 붙인다(루트 틀은 계정 언어를 따른다)
export async function generateMetadata(): Promise<Metadata> {
  const c = (await cookies()).get("q_locale")?.value, h = await headers();
  return brandedMeta(null, h.get("host"), isLocale(c) ? c : anonLocale(h.get("accept-language")));
}

// 볼 권한이 없는 콘솔 화면(시안 ErrorForbidden). 멤버가 아닌 워크스페이스와 권한 그룹이 막은 화면이 여기로 온다.
export default async function Forbidden() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/console");
  const store = await cookies();
  const c = store.get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  // 들어갈 수 있는 워크스페이스: 마지막으로 연 곳이 있으면 그곳, 아니면 이름순 첫 곳. 없으면 콘솔 입구
  const mem = await db().from("memberships").select("workspace_id").eq("account_id", user.id).eq("status", "active");
  const ids = (mem.data ?? []).map((m) => m.workspace_id as string);
  const q = db().from("workspaces").select("slug").is("deleted_at", null).order("name");
  const { data } = await (ids.length ? q.or(`owner_account_id.eq.${user.id},id.in.(${ids.join(",")})`) : q.eq("owner_account_id", user.id));
  const slugs = (data ?? []).map((w) => w.slug as string);
  const last = store.get("q_last_ws")?.value;
  const slug = last && slugs.includes(last) ? last : slugs[0];
  return <ErrorScreen kind="forbidden" locale={locale} who={user.email ? maskIdentity("email", user.email) : undefined} next={slug ? `/console/${slug}/inbox` : "/console"} />;
}
