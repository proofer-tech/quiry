import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { isLocale } from "@/lib/i18n";
import { widgetLocale, widgetSetting } from "@/lib/locale";
import { loadWidget, siteOf, widgetTheme } from "@/lib/widget";
import { CUSTOMER_POLICY_PATH, privacyOn } from "@/lib/legal";
import { themeCss } from "@/lib/theme";
import WidgetApp from "./WidgetApp";
import "@/styles/q-base.css";
import "./widget.css";

export const dynamic = "force-dynamic";

// 위젯 iframe 본체. 로더(w.js)가 첫 상호작용이나 유휴 시간 뒤에만 이 페이지를 연다.
// ?preview=1: 콘솔 설정의 테마 미리보기. 위젯 API 를 부르지 않고 예시 데이터로만 그린다(고객, 기기가 생기지 않는다).
export default async function WidgetPage({ params, searchParams }: { params: Promise<{ ws: string; widget: string }>; searchParams: Promise<{ preview?: string; lang?: string }> }) {
  const { ws, widget } = await params;
  const sp = await searchParams;
  const preview = sp.preview === "1";
  const ctx = await loadWidget(ws, widget).catch(() => null);
  if (!ctx) notFound();
  const theme = widgetTheme(ctx);
  // 위젯 언어: widget_locale(auto 면 Accept-Language 로 먼저 그리고 클라이언트가 navigator.language 로 다시 고른다).
  // 미리보기는 콘솔 언어대로 보이도록 ?lang= 을 우선한다.
  const settings = siteOf(ctx);
  const locale = preview && isLocale(sp.lang) ? sp.lang : widgetLocale(settings, (await headers()).get("accept-language"));
  // 알림 신청 칸 아래 처리방침 링크: 고객사 주소, 없으면 quiry 안내 페이지. 처리방침 시행 전이면 링크를 두지 않는다
  const legal = privacyOn() ? { name: ctx.workspace.name, url: ctx.widget.privacy_url ?? CUSTOMER_POLICY_PATH } : null;
  return (
    <>
      <style id="qw-theme" dangerouslySetInnerHTML={{ __html: themeCss(theme) }} />
      <WidgetApp
        ws={ws}
        widget={widget}
        supabaseUrl={process.env.SUPABASE_URL!}
        publishableKey={process.env.SUPABASE_PUBLISHABLE_KEY!}
        theme={theme}
        preview={preview}
        legal={legal}
        faq={ctx.widget.faq ?? []}
        intro={ctx.widget.intro_title || ctx.widget.intro_body ? { title: ctx.widget.intro_title ?? "", body: ctx.widget.intro_body ?? "" } : null}
        locale={locale}
        auto={widgetSetting(settings) === "auto"}
        businessHours={(settings as { businessHours?: BusinessHours }).businessHours ?? null}
      />
    </>
  );
}

export type BusinessHours = { tz: string; days: number[]; start: string; end: string };
