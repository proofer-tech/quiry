// user-agent 표본 판정 시험. 깨지면 exit 1. 실행: npx -y tsx scripts/test-ai-kind.ts
import assert from "node:assert/strict";
import { aiKind } from "../src/lib/ai-kind";

const cases: [string, string][] = [
  ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)", "claudebot"],
  ["Mozilla/5.0 (compatible; Claude-User/1.0; +Claude-User@anthropic.com)", "claude-user"],
  ["Mozilla/5.0 (compatible; Claude-SearchBot/1.0)", "claude-searchbot"],
  ["Mozilla/5.0 AppleWebKit/537.36 (compatible; GPTBot/1.2; +https://openai.com/gptbot)", "gptbot"],
  ["Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)", "chatgpt-user"],
  ["Mozilla/5.0 (compatible; OAI-SearchBot/1.0)", "oai-searchbot"],
  ["Mozilla/5.0 (compatible; PerplexityBot/1.0)", "perplexitybot"],
  ["Mozilla/5.0 (compatible; Perplexity-User/1.0)", "perplexity-user"],
  ["Mozilla/5.0 (compatible; Google-Extended)", "google-extended"],
  ["Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)", "bytespider"],
  ["CCBot/2.0 (https://commoncrawl.org/faq/)", "ccbot"],
  ["Cursor/0.45", "cursor"],
  ["Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/120 Safari/537.36", "other"],
  ["", "other"],
  ["curl/8.4.0", "other"],
];
for (const [ua, want] of cases) assert.equal(aiKind(ua), want, ua);
console.log(`ok ${cases.length}`);
