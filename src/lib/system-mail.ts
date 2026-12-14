import "server-only";
import { db, must } from "@/lib/db";
import type { Block } from "@/lib/send-blocks";

// send-templates 는 send-data 를 거쳐 알림 레지스트리로 되돌아오는 순환이라, 알림 어댑터가 읽는 이 함수만 따로 둔다.
// 문의 답변 알림 같은 시스템 메일이 읽는 시스템 템플릿. 행이 없거나 읽기에 실패하면 null 이라 부른 쪽이 기존 본문으로 대체한다.
// 문단 글자만 꺼낸다(굵게와 링크 같은 꾸밈은 알림 메일 틀이 정한다).
export type SystemMail = { subject: string; paragraphs: string[] };
export async function systemMail(key: string): Promise<SystemMail | null> {
  try {
    const r = must(await db().from("send_templates").select("subject,blocks").eq("system", true).eq("system_key", key).maybeSingle()) as { subject: string; blocks: Block[] } | null;
    if (!r?.subject?.trim()) return null;
    const paragraphs = (r.blocks ?? []).flatMap((b) => (b.type === "p" ? [b.runs.map((x) => x.text).join("").trim()] : [])).filter(Boolean);
    return { subject: r.subject.trim().slice(0, 200), paragraphs };
  } catch { return null; }
}
