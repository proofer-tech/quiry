import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locale } from "./i18n";

// 매뉴얼(/docs 한국어, /en/docs 영어). 원고는 src/manual/<장>.<언어>.md 이고 목차는 아래 한 곳이다.
// 장을 더하면 여기와 index.*.md 에 같이 넣는다(pnpm manual:check 가 빠진 곳을 잡는다).
export const MANUAL_GROUPS: { key: string; slugs: string[] }[] = [
  { key: "start", slugs: ["about", "login", "install", "from-channeltalk"] },
  { key: "builders", slugs: ["lovable", "cursor", "bolt", "v0", "replit"] },
  { key: "tasks", slugs: ["add-chat-nextjs", "identify-users", "email-reply"] },
  { key: "reply", slugs: ["inbox", "contacts", "my-notifications", "customer-side"] },
  { key: "settings", slugs: ["settings", "basic", "design", "conversation", "notifications", "plan-credits"] },
  { key: "form", slugs: ["forms", "form-install", "form-responses", "lovable-form", "v0-form", "nextjs-form"] },
  { key: "link", slugs: ["link-campaign"] },
  { key: "send", slugs: ["send-newsletter", "newsletter-signup"] },
  { key: "term", slugs: ["term-consent"] },
  { key: "team", slugs: ["members", "tokens", "mcp-clients"] },
  { key: "ops", slugs: ["legal", "troubleshooting"] },
];
export const MANUAL_INDEX = "index";
export const MANUAL_SLUGS = [MANUAL_INDEX, ...MANUAL_GROUPS.flatMap((g) => g.slugs)];

export const manualPath = (locale: Locale, slug: string) => `${locale === "en" ? "/en" : ""}/docs${slug === MANUAL_INDEX ? "" : `/${slug}`}`;

const cache = new Map<string, string>();
export function readManual(slug: string, locale: Locale) {
  const name = `${slug}.${locale}.md`;
  let s = cache.get(name);
  if (s === undefined) { s = readFileSync(join(process.cwd(), "src/manual", name), "utf8"); cache.set(name, s); }
  return s;
}

/** 장 제목: 원고 첫 줄의 "# 제목" */
export const manualTitle = (slug: string, locale: Locale) => /^# (.+)$/m.exec(readManual(slug, locale))?.[1].trim() ?? slug;
