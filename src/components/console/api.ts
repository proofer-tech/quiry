"use client";

import { pickLocale, t } from "@/lib/i18n";
import type { Attachment } from "@/lib/attachments";

// 콘솔 쓰기 요청. 성공하면 결과, 실패하면 사람이 읽을 문구를 던진다.
const MESSAGES: Record<string, string> = {
  unauthorized: "console.common.error.unauthorized",
  not_found: "console.common.error.notFound",
  bad_request: "console.common.error.badRequest",
  invalid_email: "console.contactEdit.invalidEmail",
  invalid_phone: "console.contactEdit.invalidPhone",
  locked: "console.common.error.forbidden",
  credit_locked: "credit.lock.err",
  credit_exhausted: "credit.exhausted.err",
  duplicate: "console.contactEdit.duplicate",
  server_error: "console.common.error.serverError",
};

export async function consoleApi<T = unknown>(ws: string, op: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch(`/api/console/${ws}/${op}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) {
    const e = j.error ?? "server_error";
    // 화면 언어는 서버가 html lang 에 심어 둔다(q_locale 쿠키)
    const locale = pickLocale(document.documentElement.lang);
    throw new Error(e.startsWith("forbidden:") ? t(locale, "console.common.error.forbidden") : MESSAGES[e] ? t(locale, MESSAGES[e]) : e);
  }
  return j as T;
}

// 첨부 올리기(진행률을 보이려고 XHR). 파일 하나씩 올리고, 서버 오류 코드(file_too_large 등)를 그대로 던진다.
export function uploadAttachment(ws: string, conversation: string, kind: "message" | "note", file: File, onProgress: (ratio: number) => void): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.set("conversation_id", conversation); fd.set("kind", kind); fd.append("file", file);
    const x = new XMLHttpRequest();
    x.open("POST", `/api/console/${ws}/upload`);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onerror = () => reject(new Error("network"));
    x.onload = () => {
      let j: { error?: string; attachments?: Attachment[] } = {};
      try { j = JSON.parse(x.responseText); } catch { /* 본문 없음 */ }
      if (x.status >= 200 && x.status < 300 && j.attachments?.[0]) resolve(j.attachments[0]);
      else reject(new Error(j.error ?? "server_error"));
    };
    x.send(fd);
  });
}
