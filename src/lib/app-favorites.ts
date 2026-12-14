import { servicesOn } from "@/lib/services-on";

// 앱 즐겨찾기 규칙(순수 함수). 저장소 접근은 app-favorites-data.ts, 레일, 팝오버, 포털은 모두 그쪽 함수만 거친다.
// 앱 순서는 services.ts 의 SERVICES 순서와 같다: 고객, 문의, 폼, 링크, 센드, 약관.
export type AppId = "lead" | "inbox" | "form" | "link" | "send" | "term";
export const APP_ORDER: readonly AppId[] = ["lead", "inbox", "form", "link", "send", "term"];
export const ALWAYS_ON: readonly AppId[] = ["lead"]; // 즐겨찾기에서 뺄 수 없는 앱: 고객. 받은 문의는 연동에서 끌 수 없을 뿐 즐겨찾기는 켜고 끌 수 있다
export const isAppId = (v: unknown): v is AppId => typeof v === "string" && (APP_ORDER as readonly string[]).includes(v);

// 연동에서 꺼진 앱(폼, 링크, 센드, 약관)은 목록에서 뺀다
export function availableApps(settings: Record<string, unknown> | null | undefined): AppId[] {
  const on = servicesOn(settings);
  return APP_ORDER.filter((a) => a === "lead" || a === "inbox" || on[a]);
}

// 저장된 앱(stored)과 연동 설정에서 즐겨찾기 목록을 만든다. 고객은 항상 들어가고 순서는 APP_ORDER 다.
// 끌 수 없는 앱(ALWAYS_ON: 고객)은 stored 와 상관없이 항상 들어간다. 기본값(저장 없음)은 고객뿐이다.
export function favoriteApps(stored: readonly string[], settings: Record<string, unknown> | null | undefined): AppId[] {
  const set = new Set<string>(stored);
  return availableApps(settings).filter((a) => ALWAYS_ON.includes(a) || set.has(a));
}

// 끌 수 있는 앱인지(별 버튼을 그릴지)
export const canToggle = (app: AppId) => !ALWAYS_ON.includes(app);

// 레일용: 지금 있는 앱(current)은 뺀다(재귀 방지)
export function railApps(favorites: readonly AppId[], current: AppId | null): AppId[] {
  return APP_ORDER.filter((a) => a !== current && favorites.includes(a));
}
