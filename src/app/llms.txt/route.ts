import { recordAiRead } from "@/lib/ai-reads";
import { llmsBody } from "@/lib/llms";

// 코딩 AI 를 위한 목록. 호스트별로 다르다: quiry.me 와 lead 는 패밀리 목차, chat, form, link, send, term 은 그 앱만(src/lib/llms.ts).
export const dynamic = "force-dynamic";
export const GET = (req: Request) => {
  recordAiRead(req, "/llms.txt");
  const host = req.headers.get("host") ?? "";
  return new Response(llmsBody(host), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300", vary: "host" } });
};
