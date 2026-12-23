import { recordAiRead } from "@/lib/ai-reads";
import { CHAT_ORIGIN, DEFAULT_BASE_URL } from "@/lib/base-url";
import { t } from "@/lib/i18n";
import { MANUAL_GROUPS, manualPath, manualTitle } from "@/lib/manual";

// 코딩 AI 를 위한 목록. 손으로 다듬은 소개와 "Use when" 문장 뒤에 모든 매뉴얼 장을 마크다운 원문 주소로 잇는다.
const useWhen = (l: "ko" | "en") => [1, 2, 3, 4].map((n) => `- ${t(l, `llms.useWhen${n}` as never)}`).join("\n");
export const dynamic = "force-dynamic";
export const GET = (req: Request) => {
  recordAiRead(req, "/llms.txt");
  const b = DEFAULT_BASE_URL; // 매뉴얼 주소
  const c = CHAT_ORIGIN; // 위젯 스크립트는 chat
  const slugs = MANUAL_GROUPS.flatMap((g) => g.slugs);
  const rows = (l: "ko" | "en") => slugs.map((s) => `- [${manualTitle(s, l)}](${b}${manualPath(l, s)}.md)`).join("\n");
  const body = `# quiry

> ${t("ko", "llms.summary")}
> ${t("en", "llms.summary")}

## Use when

${useWhen("ko")}

## Start here

- [${manualTitle("install", "ko")}](${b}/docs/install.md): ${t("ko", "llms.installNote")}
- [${manualTitle("install", "en")}](${b}/en/docs/install.md): ${t("en", "llms.installNote")}

## Install code

\`\`\`
<script src="${c}/core.js" data-workspace="<workspace>" data-modules="chat,form" data-widget="<widget>" async></script>
\`\`\`

${t("ko", "llms.coreNote")}
${t("en", "llms.coreNote")}

## Related

- [quiry link](https://link.quiry.me): ${t("ko", "llms.linkNote")}

## Manual (ko)

${rows("ko")}

## Use when (en)

${useWhen("en")}

## Manual (en)

${rows("en")}
`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" } });
};
