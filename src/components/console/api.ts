"use client";

// 콘솔 쓰기 요청. 성공하면 결과, 실패하면 사람이 읽을 문구를 던진다.
const MESSAGES: Record<string, string> = {
  unauthorized: "로그인이 만료됐습니다. 다시 로그인해 주세요",
  not_found: "대화나 고객을 찾을 수 없습니다",
  bad_request: "요청 내용을 확인해 주세요",
  server_error: "처리하지 못했습니다. 잠시 후 다시 시도해 주세요",
};

export async function consoleApi<T = unknown>(ws: string, op: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch(`/api/console/${ws}/${op}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) {
    const e = j.error ?? "server_error";
    throw new Error(e.startsWith("forbidden:") ? `권한이 없습니다(${e.slice(10)})` : MESSAGES[e] ?? e);
  }
  return j as T;
}
