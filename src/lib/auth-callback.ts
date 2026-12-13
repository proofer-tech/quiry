import { safeNext } from "@/lib/safe-next";

type Sb = {
  auth: {
    exchangeCodeForSession(code: string): Promise<{ error: { name?: string; message?: string; status?: number } | null }>;
    verifyOtp(p: { token_hash: string; type: "magiclink" | "email" }): Promise<{ error: { name?: string; message?: string; status?: number } | null }>;
    getUser(): Promise<{ data: { user: unknown | null } }>;
  };
};

// 로그인 콜백이 돌아갈 경로(출처 없이). 구글(code, error)과 메일 링크(token_hash)를 가른다.
// 교환이 실패해도 이미 로그인된 사용자가 있으면 성공으로 본다(다른 탭이 먼저 교환했거나 콜백이 두 번 불린 경우).
export async function callbackPath(u: URL, sb: Sb): Promise<string> {
  const next = safeNext(u.searchParams.get("next"));
  const code = u.searchParams.get("code");
  const tokenHash = u.searchParams.get("token_hash");
  const type = u.searchParams.get("type");
  const googleFail = `/login?next=${encodeURIComponent(next)}&e=google`;
  const expired = `/login/expired?next=${encodeURIComponent(next)}`;
  const signedIn = async () => { try { return !!(await sb.auth.getUser()).data.user; } catch { return false; } };

  if (u.searchParams.get("error") || u.searchParams.get("error_description")) {
    console.warn("auth callback: provider error", u.searchParams.get("error"), u.searchParams.get("error_code"), u.searchParams.get("error_description"));
    return (await signedIn()) ? next : googleFail;
  }
  if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return next;
    console.warn("auth callback: code exchange failed", error.name, error.status, error.message);
    return (await signedIn()) ? next : googleFail;
  }
  if (tokenHash && type) {
    const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: type as "magiclink" | "email" });
    if (!error) return next;
    console.warn("auth callback: otp verify failed", error.name, error.status, error.message);
    return (await signedIn()) ? next : expired;
  }
  return (await signedIn()) ? next : expired;
}
