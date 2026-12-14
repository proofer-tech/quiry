import { cache } from "react";
import { requireAccount } from "@/lib/console-auth";
import { t } from "@/lib/i18n";

// 레이아웃, 화면, generateMetadata 가 같은 요청에서 계정 검사를 한 번만 하도록 묶는다.
export const termCtx = cache((ws: string) => requireAccount(ws, undefined, { allowLocked: true }));

export const termTemplate = (L: string) => { const b = t(L === "en" ? "en" : "ko", "term.title.brand"); return { default: b, template: `%s - ${b}` }; };
