"use client";

import { pickLocale, t } from "@/lib/i18n";

// 콘솔 쓰기 요청. 성공하면 결과, 실패하면 사람이 읽을 문구를 던진다.
const MESSAGES: Record<string, string> = {
  unauthorized: "console.common.error.unauthorized",
  not_found: "console.common.error.notFound",
  bad_request: "console.common.error.badRequest",
  server_error: "console.common.error.serverError",
};

export async function consoleApi<T = unknown>(ws: string, op: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch(`/api/console/${ws}/${op}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) {
    const e = j.error ?? "server_error";
    // 화면 언어는 서버가 html lang 에 심어 둔다(q_locale 쿠키)
    const locale = pickLocale(document.documentElement.lang);
    throw new Error(e.startsWith("forbidden:") ? t(locale, "console.common.error.forbidden") : MESSAGES[e] ? t(locale, MESSAGES[e]) : e);
  }
  return j as T;
}
