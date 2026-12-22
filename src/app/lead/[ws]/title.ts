import { cache } from "react";
import type { Metadata } from "next";
import { requireAccount } from "@/lib/console-auth";
import { t } from "@/lib/i18n";

// 레이아웃, 화면, generateMetadata 가 같은 요청에서 계정 검사를 한 번만 하도록 묶는다(센드의 title.ts 와 같다).
export const leadCtx = cache((ws: string) => requireAccount(ws, `/console/${ws}`, { allowLocked: true, allowOverLimit: true }));
export const leadTemplate = (L: string) => { const b = t(L === "en" ? "en" : "ko", "lead.title.brand"); return { default: b, template: `%s - ${b}` }; };

/** 고정 화면 이름(i18n 키)으로 제목을 만든다 */
export const leadTitle = (key: string) => async ({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> => {
  try { return { title: t((await leadCtx((await params).ws)).locale, key) }; } catch { return {}; }
};
