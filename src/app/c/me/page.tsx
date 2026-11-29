import { appCtx } from "../data";
import SignedOut from "../SignedOut";

export const dynamic = "force-dynamic";

// 로그아웃 상태로 직접 들어오면 로그인 화면. 로그인 상태의 화면은 내 정보 티켓이 채운다
export default async function CMe() {
  const { s, L } = await appCtx();
  if (!s) return <SignedOut L={L} />;
  return <main style={{ minHeight: "100dvh" }} />;
}
