"use client";

// 콘솔 쓰기 요청. 성공하면 결과, 실패하면 사람이 읽을 문구를 던진다.
const MESSAGES: Record<string, string> = {
  unauthorized: "로그인이 만료됐어요. 다시 로그인해 주세요.",
  not_found: "문의나 고객을 찾을 수 없어요.",
  bad_request: "입력한 내용을 확인해 주세요.",
  server_error: "처리하지 못했어요. 잠시 후 다시 시도해 주세요.",
};

export async function consoleApi<T = unknown>(ws: string, op: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch(`/api/console/${ws}/${op}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) {
    const e = j.error ?? "server_error";
    throw new Error(e.startsWith("forbidden:") ? "권한이 없어요. 관리자에게 권한 그룹을 요청해 주세요." : MESSAGES[e] ?? e);
  }
  return j as T;
}
