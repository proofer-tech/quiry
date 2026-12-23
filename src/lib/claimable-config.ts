// 임시 워크스페이스(가입 없이 먼저 붙기)의 숫자와 문구를 한 곳에 둔다. 값을 바꿀 때는 이 파일만 고친다.
export const CLAIMABLE = {
  expiresDays: 7, // 기한: 지나면 위젯이 조용히 꺼지고 받은 것을 지운다
  limits: { sites: 1, newConversations: 50, formResponses: 100 }, // 발송과 문자는 계정에 연결한 뒤에
  maxWrongCodes: 5, // 연결 코드 오입력 한도: 넘으면 링크 잠금
  createRate: { perHour: 5 }, // 같은 IP 가 한 시간에 새로 만들 수 있는 수
  maxModules: 5,
  defaultModules: ["chat"],
  // 연결 띠와 코드를 보여 줄 미리보기 주소: 호스트 정확히 일치 또는 "*." 로 시작하면 그 아래 호스트
  previewHosts: ["localhost", "127.0.0.1", "*.lovable.app", "*.vercel.app", "*.replit.dev", "*.netlify.app", "*.pages.dev", "*.github.io"],
  autoReplyKey: "claimable.autoReply", // 문구는 사전(src/lib/i18n.ts)에 둔다: 문의가 접수됐어요. 사이트 운영자가 확인하면 답해 드려요.
} as const;

export const isPreviewHost = (host: string) =>
  CLAIMABLE.previewHosts.some((p) => (p.startsWith("*.") ? host.endsWith(p.slice(1)) : host === p));
