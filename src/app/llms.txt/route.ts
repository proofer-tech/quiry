import { baseUrl } from "@/lib/base-url";
import { t } from "@/lib/i18n";
import { MANUAL_GROUPS, manualPath, manualTitle } from "@/lib/manual";

// 코딩 AI 를 위한 목록. 설치 문서 원문을 맨 앞에 두고 나머지 매뉴얼 장을 잇는다.
export const GET = () => {
  const b = baseUrl();
  const rows = MANUAL_GROUPS.flatMap((g) => g.slugs).filter((s) => s !== "install").map((s) => `- [${manualTitle(s, "ko")}](${b}${manualPath("ko", s)})`);
  const body = `# quiry\n\n> ${t("ko", "llms.summary")}\n\n## ${t("ko", "llms.install")}\n\n- [${t("ko", "llms.installDoc")}](${b}/docs/install.md): ${t("ko", "llms.installNote")}\n\n## ${t("ko", "llms.manual")}\n\n${rows.join("\n")}\n`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" } });
};
