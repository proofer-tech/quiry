import { cache } from "react";
import { requireAccount } from "@/lib/console-auth";

// 레이아웃, 화면, generateMetadata 가 같은 요청에서 계정 검사를 한 번만 하도록 묶는다.
export const sendCtx = cache((ws: string) => requireAccount(ws, undefined, { allowLocked: true }));

// 제목 템플릿 브랜드는 계정 언어를 따른다(페이지-제목.md).
export const sendTemplate = (L: string) => ({ default: L === "en" ? "quiry send" : "quiry 센드", template: L === "en" ? "%s - quiry send" : "%s - quiry 센드" });
