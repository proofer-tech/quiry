import { notFound } from "next/navigation";
import { loadWidget, widgetTheme } from "@/lib/widget";
import { themeCss } from "@/lib/theme";
import WidgetApp from "./WidgetApp";
import "@/styles/q-base.css";
import "./widget.css";

export const dynamic = "force-dynamic";

// 위젯 iframe 본체. 로더(w.js)가 첫 상호작용이나 유휴 시간 뒤에만 이 페이지를 연다.
// ?preview=1: 콘솔 설정의 테마 미리보기. 위젯 API 를 부르지 않고 예시 데이터로만 그린다(고객, 기기가 생기지 않는다).
export default async function WidgetPage({ params, searchParams }: { params: Promise<{ ws: string; widget: string }>; searchParams: Promise<{ preview?: string }> }) {
  const { ws, widget } = await params;
  const preview = (await searchParams).preview === "1";
  const ctx = await loadWidget(ws, widget).catch(() => null);
  if (!ctx) notFound();
  const theme = widgetTheme(ctx);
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
        businessHours={(ctx.workspace.settings as { businessHours?: BusinessHours }).businessHours ?? null}
      />
    </>
  );
}

export type BusinessHours = { tz: string; days: number[]; start: string; end: string };
