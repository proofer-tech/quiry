import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { originAllowed } from "@/lib/favicon";
import { headers } from "next/headers";
import { isLocale } from "@/lib/i18n";
import { widgetLocale, widgetSetting } from "@/lib/locale";
import { HttpError, loadWidget, siteOf, widgetTheme } from "@/lib/widget";
import { CUSTOMER_POLICY_PATH } from "@/lib/legal";
import { privacyOn } from "@/lib/legal-data-public";
import { themeCss } from "@/lib/theme";
import WidgetApp from "./WidgetApp";
import "@/styles/q-base.css";
import "./widget.css";
import { hideBrandOf } from "@/lib/brand";

export const dynamic = "force-dynamic";

// 고객사 화면이라 quiry 브랜드 없이 intro_title, 없으면 사이트 이름만 단다
export async function generateMetadata({ params }: { params: Promise<{ ws: string; widget: string }> }): Promise<Metadata> {
  const { ws, widget } = await params;
  const ctx = await loadWidget(ws, widget).catch(() => null);
  if (!ctx) return {};
  return { title: { absolute: ctx.widget.intro_title || ctx.widget.display_name || ctx.widget.name } };
}

// 위젯 iframe 본체. 로더(w.js)가 첫 상호작용이나 유휴 시간 뒤에만 이 페이지를 연다.
// ?preview=1: 콘솔 설정의 테마 미리보기. 위젯 API 를 부르지 않고 예시 데이터로만 그린다(고객, 기기가 생기지 않는다).
export default async function WidgetPage({ params, searchParams }: { params: Promise<{ ws: string; widget: string }>; searchParams: Promise<{ preview?: string; lang?: string }> }) {
  const { ws, widget } = await params;
  const sp = await searchParams;
  const preview = sp.preview === "1";
  // 사이트가 없을 때(404)만 위젯 없음 화면. DB 장애 같은 오류는 그대로 던져 w/error.tsx 의 불러오기 실패 화면이 받는다
  const ctx = await loadWidget(ws, widget).catch((e) => { if (e instanceof HttpError && e.status === 404) return null; throw e; });
  if (!ctx) notFound();
  // 허용 도메인을 정해 둔 사이트는 그 밖의 페이지에 심은 위젯을 열지 않는다(Referer 가 있을 때만 판정. 미리보기는 제외)
  // ponytail: Referer 를 안 보내는 브라우저 설정은 통과한다. 엄격히 막으려면 로더가 host 를 쿼리로 넘기고 서명한다
  const isLocalOrigin = (o: string) => ["localhost", "127.0.0.1"].includes(new URL(o).hostname); // 로컬 개발 주소는 허용 도메인과 상관없이 연다
  const allowed = ctx.widget.allowed_origins ?? [];
  const ref = (await headers()).get("referer");
  let refOrigin: string | null = null;
  try { refOrigin = ref ? new URL(ref).origin : null; } catch { /* 형식이 틀린 Referer 는 없는 것으로 */ }
  if (!preview && allowed.length && refOrigin && refOrigin !== new URL(process.env.PUBLIC_BASE_URL ?? "http://x").origin && !originAllowed(refOrigin, allowed) && !isLocalOrigin(refOrigin)) notFound();
  const theme = widgetTheme(ctx);
  // 위젯 언어: widget_locale(auto 면 Accept-Language 로 먼저 그리고 클라이언트가 navigator.language 로 다시 고른다).
  // 미리보기는 콘솔 언어대로 보이도록 ?lang= 을 우선한다.
  const settings = siteOf(ctx);
  const locale = preview && isLocale(sp.lang) ? sp.lang : widgetLocale(settings, (await headers()).get("accept-language"));
  // 알림 신청 칸 아래 처리방침 링크: 고객사 주소, 없으면 quiry 안내 페이지. 처리방침 시행 전이면 링크를 두지 않는다
  const legal = (await privacyOn()) ? { name: ctx.workspace.name, url: ctx.widget.privacy_url ?? CUSTOMER_POLICY_PATH } : null;
  return (
    <>
      <style id="qw-theme" dangerouslySetInnerHTML={{ __html: themeCss(theme) }} />
      <WidgetApp
        ws={ws}
        hideBrand={hideBrandOf(ctx.workspace, "chat")}
        widget={widget}
        supabaseUrl={process.env.SUPABASE_URL!}
        publishableKey={process.env.SUPABASE_PUBLISHABLE_KEY!}
        theme={theme}
        preview={preview}
        legal={legal}
        faq={ctx.widget.faq ?? []}
        intro={ctx.widget.intro_title || ctx.widget.intro_body ? { title: ctx.widget.intro_title ?? "", body: ctx.widget.intro_body ?? "" } : null}
        locale={locale}
        pageSlug={ctx.widget.page_slug}
        auto={widgetSetting(settings) === "auto"}
        businessHours={(settings as { businessHours?: BusinessHours }).businessHours ?? null}
      />
    </>
  );
}

export type BusinessHours = { tz: string; days: number[]; start: string; end: string };
