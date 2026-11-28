import { notFound } from "next/navigation";
import { loadWidget, widgetTheme } from "@/lib/widget";
import { themeCss } from "@/lib/theme";
import WidgetApp from "./WidgetApp";
import "@/styles/q-base.css";
import "./widget.css";

export const dynamic = "force-dynamic";

// 위젯 iframe 본체. 로더(w.js)가 첫 상호작용이나 유휴 시간 뒤에만 이 페이지를 연다.
export default async function WidgetPage({ params }: { params: Promise<{ ws: string; widget: string }> }) {
  const { ws, widget } = await params;
  const ctx = await loadWidget(ws, widget).catch(() => null);
  if (!ctx) notFound();
  const theme = widgetTheme(ctx);
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: themeCss(theme) }} />
      <WidgetApp
        ws={ws}
        widget={widget}
        supabaseUrl={process.env.SUPABASE_URL!}
        publishableKey={process.env.SUPABASE_PUBLISHABLE_KEY!}
        theme={theme}
        businessHours={(ctx.workspace.settings as { businessHours?: BusinessHours }).businessHours ?? null}
      />
    </>
  );
}

export type BusinessHours = { tz: string; days: number[]; start: string; end: string };
