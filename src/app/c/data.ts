import "server-only";
import { headers } from "next/headers";
import { authCustomer, type CustomerSession } from "@/lib/customer";
import { anonLocale } from "@/lib/locale";

// 서버 컴포넌트에서 고객 세션과 언어를 읽는다(세션이 없으면 null)
export async function appCtx(): Promise<{ s: CustomerSession | null; L: ReturnType<typeof anonLocale> }> {
  const h = await headers();
  const s = await authCustomer(new Request("http://localhost", { headers: { cookie: h.get("cookie") ?? "" } })).catch(() => null);
  return { s, L: anonLocale(h.get("accept-language")) };
}

// 서비스마다 보드 색 토큰을 돌려 쓴다(사이트 id 로 고정)
const TONES = ["var(--q-primary)", "var(--q-ink)", "var(--q-success)", "var(--q-primary-hover)", "var(--q-ink-sub)"];
export const toneOf = (id: string) => TONES[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length];
export const initialOf = (name: string) => [...name.trim()][0] ?? "?";
