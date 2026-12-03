"use client";
import { createBrowserClient } from "@supabase/ssr";
import { cookieDomain } from "./cookie-domain";
import type { SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

// 운영자 브라우저 클라이언트(쿠키 세션). 실시간 구독과 로그인에만 쓴다.
export function browserSupabase(url: string, key: string) {
  if (!client) client = createBrowserClient(url, key, { cookieOptions: { domain: cookieDomain(location.hostname) } });
  return client;
}
