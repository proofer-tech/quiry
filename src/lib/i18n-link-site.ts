// quiry link 랜딩(link.quiry.me)과 quiry.me 연동(고객 활동 링크 카드, 설문 공유 짧은 링크, 레일) 문구: link.landing.*, link.card.*, link.share.*, link.rail.*. i18n.ts 가 ko, en 사전에 합친다.
// 랜딩 본문은 form 랜딩처럼 src/app/link/landing-html.ts 안에 둔다(한국어만).
export const linkSiteKo: Record<string, string> = {
  // src/app/console/[ws]/layout.tsx | 콘솔 레일 quiry 링크 바로가기(시안 CmpConsoleRail)
  "link.rail.go": "quiry 링크로 가기",
  "intro.link.go": "quiry 링크 둘러보기",
  "intro.link.form.title": "설문 주소를 quiry 링크로 나눠 보세요",
  "intro.link.form.body": "짧은 링크와 QR로 설문을 돌리면 응답마다 어느 링크로 들어왔는지 남아요. 왼쪽 아래 하늘색 아이콘으로 오가요.",
  "intro.link.inbox.title": "짧은 링크와 QR은 quiry 링크에서 만들어요",
  "intro.link.inbox.body": "링크로 들어온 방문자가 문의하면 받은 문의와 고객 기록에 어느 링크로 왔는지 붙어요. 왼쪽 아래 하늘색 아이콘으로 오가요.",
  "link.rail.tip": "quiry 링크",
  // src/components/link/LinkCard.tsx, src/lib/contact-link-activity.ts | 고객 활동 '링크로 들어옴'(시안 ContactActivityLink, CmpLinkCard)
  "link.card.kind": "링크로 들어옴 (quiry link)",
  "link.card.came": "링크로 들어옴",
  "link.card.cameTouch": "{touch}, 링크로 들어옴",
  "link.card.view": "링크 보기",
  "link.card.source": "들어온 곳",
  "link.card.dest": "도착 페이지",
  "link.card.utm": "UTM",
  "link.card.device": "기기",
  "link.card.direct": "직접",
  "link.card.qr": "QR 스캔",
  "link.card.firstTip": "{date}, {name} 링크로 {dest} 에 처음 들어옴",
  // src/components/link/ShortLink.tsx, src/app/form/[ws]/f/[id]/FormShare.tsx | 설문 공유 창의 짧은 링크 줄(시안 FormShareLink, CmpShortLink)
  "link.share.title": "짧은 링크",
  "link.share.stats": "클릭 {n} · 통계 보기",
};
export const linkSiteEn: Record<string, string> = {
  "link.rail.go": "Go to quiry link",
  "intro.link.go": "Explore quiry link",
  "intro.link.form.title": "Split your survey address with quiry link",
  "intro.link.form.body": "Share the survey with short links and QR codes, and each response records which link it came from. Switch with the sky blue icon at the bottom left.",
  "intro.link.inbox.title": "Make short links and QR codes in quiry link",
  "intro.link.inbox.body": "When a visitor who came through a link sends a message, Inbox and the customer record show which link they used. Switch with the sky blue icon at the bottom left.",
  "link.rail.tip": "quiry link",
  "link.card.kind": "Came from a link (quiry link)",
  "link.card.came": "Came from a link",
  "link.card.cameTouch": "{touch}, came from a link",
  "link.card.view": "View link",
  "link.card.source": "Came from",
  "link.card.dest": "Landing page",
  "link.card.utm": "UTM",
  "link.card.device": "Device",
  "link.card.direct": "Direct",
  "link.card.qr": "QR scan",
  "link.card.firstTip": "{date}, first came to {dest} from the link {name}",
  "link.share.title": "Short link",
  "link.share.stats": "{n} clicks · View stats",
};
