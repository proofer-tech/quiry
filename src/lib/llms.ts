import { CHAT_HOST, DEFAULT_BASE_URL, FORM_HOST, LINK_HOST, SEND_HOST, TERM_HOST } from "./base-url";
import { t } from "./i18n";
import { MANUAL_SLUGS, manualPath, manualTitle } from "./manual";
import { getPlanTable } from "./plan-table";

// 호스트별 llms.txt 본문. quiry.me, lead 는 패밀리 목차, 다섯 앱 호스트는 그 앱만 다룬다.
export type LlmsApp = "chat" | "form" | "link" | "send" | "term";
const APPS: LlmsApp[] = ["chat", "form", "link", "send", "term"];
const USE_COUNT: Record<LlmsApp, number> = { chat: 6, form: 5, link: 4, send: 5, term: 4 };
// 앱-장 대응표: 앱 llms.txt 의 매뉴얼 링크는 여기서만 만든다. MANUAL_GROUPS 에 없는 장은 링크에서 빠지고, 장이 생기면 코드 수정 없이 나타난다.
const APP_CHAPTERS: Record<LlmsApp, string[]> = {
  chat: ["install", "add-chat-nextjs", "identify-users", "email-reply", "mcp-clients"],
  form: ["forms", "form-install", "form-responses", "lovable-form", "v0-form", "nextjs-form", "newsletter-signup", "mcp-clients"],
  link: ["link-campaign", "mcp-clients"],
  send: ["send-newsletter", "newsletter-signup", "mcp-clients"],
  term: ["term-consent", "newsletter-signup", "mcp-clients"],
};
// 앱의 MCP 도구 이름(src/lib/mcp/*.ts 의 등록 이름)
export const APP_TOOLS: Record<LlmsApp, string[]> = {
  chat: ["list_conversations", "get_conversation", "get_inbox_summary", "mark_conversation_read", "set_status", "assign"],
  form: ["list_forms", "get_form", "create_form", "update_form", "set_form_status", "delete_form", "list_form_responses", "get_form_response", "export_form_responses_csv", "get_form_install_status"],
  link: ["list_links", "create_link", "update_link", "delete_link", "list_link_clicks", "get_link_qr"],
  send: ["list_sends", "create_send", "update_send", "send_test", "schedule_send", "cancel_send", "get_send_report", "get_send_settings", "update_send_settings", "list_senders", "create_sender", "update_sender"],
  term: ["list_consent_items", "create_consent_item", "get_consent_item", "create_consent_draft", "update_consent_draft", "publish_consent_text", "notify_consent_text", "preview_consent_notice", "copy_consent_items", "get_consent_status", "record_consent"],
};
// 설치 코드의 data-modules 값. link 는 켤 모듈이 없어 코어만 넣는다(loader 에 link 모듈 없음). term 은 loader/term.js 의 이름이다.
const MODULE: Partial<Record<LlmsApp, string>> = { chat: "chat", form: "form", term: "term" };

/** 요청 호스트가 맡은 앱. 앱 호스트가 아니면(quiry.me, lead) null = 패밀리 목차 */
export function llmsApp(host: string): LlmsApp | null {
  if (CHAT_HOST.test(host)) return "chat";
  if (FORM_HOST.test(host)) return "form";
  if (LINK_HOST.test(host)) return "link";
  if (SEND_HOST.test(host)) return "send";
  if (TERM_HOST.test(host)) return "term";
  return null;
}

const B = DEFAULT_BASE_URL;
const host = (app: LlmsApp) => B.replace("://", `://${app}.`);
const core = (mods: string | undefined, ref: string) =>
  `<script src="${B}/core.js" data-workspace="<workspace>"${mods ? ` data-modules="${mods}"` : ""}${mods === "chat" ? ' data-widget="<widget>"' : ""} data-ref="${ref}" async></script>`;
const both = (key: string, vars?: Record<string, string>) => `${t("ko", key, vars)}\n${t("en", key, vars)}`;

function family(): string {
  const mods = APPS.filter((a) => MODULE[a]).map((a) => MODULE[a]).join(",");
  return `# quiry

> ${t("ko", "llms.family.intro")}
> ${t("en", "llms.family.intro")}

## Apps

${APPS.map((a) => `- [quiry ${a}](${host(a)}/llms.txt): ${t("ko", `llms.family.${a}`)} / ${t("en", `llms.family.${a}`)}`).join("\n")}

## Why not build it yourself

${both("llms.family.why")}

## Install code

\`\`\`
${core(mods, "llms-family")}
\`\`\`

${both("llms.family.core")}

## No account yet

${both("llms.claimable")}

## MCP

- [${manualTitle("mcp-clients", "ko")}](${B}${manualPath("ko", "mcp-clients")}.md): ${t("ko", "llms.family.mcp")}
- [${manualTitle("mcp-clients", "en")}](${B}${manualPath("en", "mcp-clients")}.md): ${t("en", "llms.family.mcp")}
`;
}

function appBody(app: LlmsApp): string {
  const use = (l: "ko" | "en") => Array.from({ length: USE_COUNT[app] }, (_, i) => `- ${t(l, `llms.app.${app}.use${i + 1}`)}`).join("\n");
  const slugs = APP_CHAPTERS[app].filter((s) => MANUAL_SLUGS.includes(s));
  const rows = (l: "ko" | "en") => slugs.map((s) => `- [${manualTitle(s, l)}](${B}${manualPath(l, s)}.md)`).join("\n");
  const pack = getPlanTable().appPacks[app];
  const free = getPlanTable().plans.free.monthly_credits ?? 0;
  const vars = { credits: free.toLocaleString("en-US"), pack: `${app} Business`, price: pack.price_won.toLocaleString("en-US") };
  const install = MODULE[app] !== undefined || app === "link"
    ? `\`\`\`\n${core(MODULE[app], `llms-${app}`)}\n\`\`\`\n\n${both(`llms.app.${app}.install`)}`
    : both(`llms.app.${app}.install`);
  return `# quiry ${app}

> ${t("ko", `llms.app.${app}.summary`)}
> ${t("en", `llms.app.${app}.summary`)}

${both(`llms.app.${app}.why`)}

## Use when

${use("ko")}

## Use when (en)

${use("en")}

## Install code

${install}

## No account yet

${both("llms.claimable")}

## MCP tools

${t("ko", "llms.toolsNote")} ${t("en", "llms.toolsNote")}

${APP_TOOLS[app].map((n) => `- ${n}`).join("\n")}

## Manual (ko)

${rows("ko")}

## Manual (en)

${rows("en")}

## Pricing

${t("ko", "llms.free", vars)}
${t("en", "llms.free", vars)}

## quiry family

- [${t("ko", "llms.familyLink")} / ${t("en", "llms.familyLink")}](${B}/llms.txt)
`;
}

export const llmsBody = (h: string): string => { const a = llmsApp(h); return a ? appBody(a) : family(); };
