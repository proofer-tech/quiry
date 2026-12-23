// user-agent 로 알려진 AI 크롤러와 에이전트를 묶는다. 모르면 other. 위에서부터 처음 맞는 줄.
// ponytail: 부분 문자열 표. 새 에이전트는 줄만 더한다
const KINDS: [string, RegExp][] = [
  ["claude-user", /claude-user/i], ["claude-searchbot", /claude-searchbot/i], ["claudebot", /claudebot|anthropic-ai|claude-web/i],
  ["chatgpt-user", /chatgpt-user/i], ["oai-searchbot", /oai-searchbot/i], ["gptbot", /gptbot/i],
  ["perplexity-user", /perplexity-user/i], ["perplexitybot", /perplexitybot/i],
  ["google-extended", /google-extended/i], ["bytespider", /bytespider/i], ["ccbot", /ccbot/i],
  ["cursor", /cursor/i], ["codex", /codex/i], ["claude-code", /claude-code|claude-cli/i],
  ["applebot-extended", /applebot-extended/i], ["meta-ai", /meta-externalagent|facebookbot/i], ["amazonbot", /amazonbot/i],
  ["cohere", /cohere-ai/i], ["duckassistbot", /duckassistbot/i], ["mistral", /mistralai-user/i], ["youbot", /youbot/i],
];
export const aiKind = (ua: string): string => KINDS.find(([, re]) => re.test(ua))?.[0] ?? "other";
