// link 랜딩 영어판 본문. 한국어 마크업(landing-html.ts)을 그대로 쓰고 문구만 docs/link-landing-en.md 로 바꾼다.
// ponytail: 마크업을 복제하지 않고 문구 치환표로 둔다. 한국어 문구가 바뀌면 아래 assert 가 빌드에서 바로 알린다
import { LINK_LANDING_HTML } from "./landing-html";

const PAIRS: [string, string][] = [
 [
  "aria-label=\"짧은 링크 만들기\"",
  "aria-label=\"Shorten a link\""
 ],
 [
  ">줄일 주소<",
  ">Address to shorten<"
 ],
 [
  "placeholder=\"줄일 주소를 붙여 넣으세요\"",
  "placeholder=\"Paste the address to shorten\""
 ],
 [
  ">짧게 만들기<",
  ">Shorten<"
 ],
 [
  "만든 링크는 로그인해서 저장해요. 무료예요.",
  "Log in to save the link. It's free."
 ],
 [
  "도입 전에<br>자주 묻는 질문",
  "Before you start.<br>Frequently asked questions"
 ],
 [
  "aria-label=\"quiry 링크\"",
  "aria-label=\"quiry link\""
 ],
 [
  "<nav aria-label=\"주요 메뉴\">",
  "<nav aria-label=\"Main menu\">"
 ],
 [
  "        <a href=\"#how\">링크가 고객으로</a>\n",
  ""
 ],
 [
  ">AI로 만들기<",
  ">Make with AI<"
 ],
 [
  ">요금<",
  ">Pricing<"
 ],
 [
  ">자주 묻는 질문<",
  ">FAQ<"
 ],
 [
  ">로그인<",
  ">Log in<"
 ],
 [
  "무료로 시작하기",
  "Start free"
 ],
 [
  "김서연 · 오후 1:40</span>명함 QR 찍고 들어왔어요",
  "Seoyeon Kim · 1:40 PM</span>I scanned the QR on your card"
 ],
 [
  "이지원 · 오후 2:14</span>박람회에서 뵌 분이시죠? 견적 바로 보내 드릴게요.",
  "Jiwon Lee · 2:14 PM</span>You're the one I met at the expo, right? I'll send the quote now."
 ],
 [
  "<span class=\"li\">링크를 누른 사람이</span>",
  "<span class=\"li\">Do you know if the people</span>"
 ],
 [
  "고객이 됐는지 아시나요?<svg",
  "who clicked your link became customers?<svg"
 ],
 [
  "단축 URL과 QR에 어디서 왔는지 담아 두세요.<br>그 방문자가 문의를 남기면 고객 기록에 링크가 같이 붙어요.",
  "Shorten a URL, make a QR code, and keep where each visitor came from.<br>When that visitor sends an inquiry, the link is attached to their customer record."
 ],
 [
  "예시 링크 눌러 보기",
  "Try the sample link"
 ],
 [
  "aria-label=\"명함 QR 링크를 만들고, 그 링크로 들어온 김서연 님의 설문 접수가 고객 기록에 링크와 함께 쌓인 모습\"",
  "aria-label=\"A business card QR link is created, and the survey Seoyeon Kim submitted after arriving through it is saved to the customer record together with the link\""
 ],
 [
  "alt=\"quiry link 새 링크 창: 줄일 주소, 이름, UTM 키와 값\"",
  "alt=\"quiry link new link window: the address to shorten, a name, and UTM keys and values\""
 ],
 [
  "alt=\"quiry.me 고객 활동: 링크로 들어옴 카드와 그 뒤의 설문 제출\"",
  "alt=\"quiry.me customer activity: a came-through-a-link card followed by a survey submission\""
 ],
 [
  "링크를<br>누르고 나면",
  "After<br>the click"
 ],
 [
  "<b>1</b>누른 순간",
  "<b>1</b>The moment of the click"
 ],
 [
  "누가 어디서 왔는지<br>바로 보여요",
  "See who came<br>from where, right away"
 ],
 [
  "누를 때마다 시각, 출처, 기기, 지역, UTM 값이 기록돼요. 광고 클릭 ID와 QR 스캔 여부도 함께 남고, IP 주소는 저장하지 않아요.",
  "Every click records the time, source, device, region, and UTM values. Ad click IDs and whether the visitor scanned a QR code are saved too. IP addresses are not stored."
 ],
 [
  "alt=\"링크 상세의 접속 기록: 누를 때마다 시각, 들어온 곳, UTM, 기기, 지역, 이어진 quiry 고객이 한 줄씩\"",
  "alt=\"Click log on a link's detail page: one row per click with time, referrer, UTM, device, region, and the connected quiry customer\""
 ],
 [
  "<b>2</b>문의를 남기면",
  "<b>2</b>When they send an inquiry"
 ],
 [
  "문의가 오면<br>처음 누른 링크가 따라와요",
  "The first link they clicked<br>follows the inquiry"
 ],
 [
  "링크로 들어온 방문자가 설문을 내거나 대화를 시작하면 고객 활동에 그 클릭이 함께 보여요. 30일 안에 다시 와서 문의해도 처음 눌렀던 링크와 이어져요.",
  "When a visitor from a link submits a survey or starts a chat, that click shows up in the customer's activity. Even if they come back and write to you within 30 days, it still connects to the first link they clicked."
 ],
 [
  "alt=\"quiry.me 고객 활동: 설문 제출 바로 전에 링크로 들어옴 카드(링크드인 quiry 출시 글)\"",
  "alt=\"quiry.me customer activity: a came-through-a-link card right before a survey submission (LinkedIn post about the quiry launch)\""
 ],
 [
  "<b>3</b>링크끼리 비교",
  "<b>3</b>Compare links"
 ],
 [
  "클릭 말고<br>고객 수로 비교해요",
  "Compare by customers,<br>not clicks"
 ],
 [
  "링크마다 클릭 수 옆에 고객이 된 사람 수가 있어요. 숫자를 누르면 그 고객들의 기록이 열려요.",
  "Next to each link's click count, you see how many people became customers. Select the number to open those customers' records."
 ],
 [
  "alt=\"링크 목록: 링크마다 클릭, 방문자, 이어진 고객 수\"",
  "alt=\"Link list: clicks, visitors, and connected customers for each link\""
 ],
 [
  "다른 URL 단축 서비스를 쓰던 때는",
  "When you used another URL shortener"
 ],
 [
  "클릭 수에서 끝나던 통계",
  "Stats that stopped at clicks"
 ],
 [
  "몇 번 눌렸는지는 알아도 누가 문의했는지는 몰랐습니다.",
  "You knew how many clicks you got. You didn't know who wrote to you."
 ],
 [
  "손으로 붙이던 UTM",
  "UTM tags typed by hand"
 ],
 [
  "주소 뒤에 utm_source를 직접 적다가 오타가 났습니다.",
  "You typed utm_source after the address yourself, and sometimes mistyped it."
 ],
 [
  "따로 뽑던 QR",
  "A QR code made somewhere else"
 ],
 [
  "QR 생성기 이미지는 주소를 바꾸면 다시 인쇄해야 했습니다.",
  "With a QR generator image, changing the address meant reprinting."
 ],
 [
  "물어봐야 알던 유입 경로",
  "Asking visitors how they found you"
 ],
 [
  "상담 중에 어디서 보고 오셨는지 고객에게 물었습니다.",
  "In the middle of a conversation, you had to ask the customer where they saw you."
 ],
 [
  "링크도 고객 기록에 남기세요",
  "Keep the link in your customer record too"
 ],
 [
  "코딩 AI로 만들기",
  "Make with a coding AI"
 ],
 [
  "링크와 QR은<br>AI에게 말로 맡기세요",
  "Leave links and QR codes<br>to your AI"
 ],
 [
  "quiry를 연결한 Claude나 Cursor에 아래 문장을 보내면 짧은 링크와 QR을 만들어 줍니다. 사이트에 quiry 설치 코드가 이미 있다면 링크로 온 방문자를 잇는 데 더 할 일은 없어요.",
  "Send the sentence below to Claude or Cursor connected to quiry, and it makes the short link and the QR code. If your site already has the quiry install code, there is nothing more to do to connect visitors who arrive by link."
 ],
 [
  "aria-label=\"만드는 방법\"",
  "aria-label=\"How to make it\""
 ],
 [
  ">AI에게 부탁<",
  ">Ask the AI<"
 ],
 [
  ">사이트 쪽 코드<",
  ">Code for your site<"
 ],
 [
  ">복사</button>",
  ">Copy</button>"
 ],
 [
  "quiry 링크로 <span class=\"s\">proofer.tech/pricing</span> 짧은 링크를 만들어 줘. 출처는 <span class=\"s\">card</span>, 매체는 <span class=\"s\">qr</span>, 캠페인은 <span class=\"s\">2026-kfair</span> 로 하고, 명함에 넣을 QR을 가운데 로고 넣은 SVG로 받아 줘.",
  "Make a short link for quiry link to <span class=\"s\">proofer.tech/pricing</span>. Set the source to <span class=\"s\">card</span>, the medium to <span class=\"s\">qr</span>, and the campaign to <span class=\"s\">2026-kfair</span>. Give me the QR code for my business card as an SVG with a logo in the center."
 ],
 [
  "&lt;!-- quiry 코어만 있으면 돼요. 이미 쓰는 설치 코드도 그대로 --&gt;",
  "&lt;!-- All you need is the quiry core. Your existing install code works as is --&gt;"
 ],
 [
  "// link.quiry.me/Ev2rH5 를 누르면",
  "// Clicking link.quiry.me/Ev2rH5 takes the visitor to"
 ],
 [
  "// proofer.tech/pricing?utm_source=card&amp;qlk=c_8f2a 로 도착",
  "// proofer.tech/pricing?utm_source=card&amp;qlk=c_8f2a"
 ],
 [
  "// 설치 코드가 qlk 를 30일 기억하고 주소창에서 지워요",
  "// The install code remembers qlk for 30 days and removes it from the address bar"
 ],
 [
  "aria-label=\"만든 링크의 QR 카드와, 그 QR을 넣은 명함\"",
  "aria-label=\"The QR card for the link you made, and the business card with that QR code\""
 ],
 [
  "<b>이지원</b><span>프루퍼 · 고객 성공</span>",
  "<b>Jiwon Lee</b><span>Proofer · Customer Success</span>"
 ],
 [
  "<b>명함 QR</b><span>클릭 214</span>",
  "<b>Business card QR</b><span>214 clicks</span>"
 ],
 [
  "무료로 링크를 만들어 보세요",
  "Make your first link for free"
 ],
 [
  "사이트에서 <a class=\"sib\" href=\"https://quiry.me\">quiry 문의 위젯</a>을 쓰는 팀은 지금 워크스페이스와 요금제 그대로 씁니다.",
  "If your site already uses the <a class=\"sib\" href=\"https://quiry.me\">quiry inquiry widget</a>, you keep your current workspace and plan."
 ],
 [
  "링크 유입을 처음 재 보는 팀",
  "For teams measuring link traffic for the first time"
 ],
 [
  "단축 URL과 QR (SVG, PNG)",
  "Short URLs and QR codes (SVG, PNG)"
 ],
 [
  "UTM 입력 도우미와 클릭 기록",
  "UTM input helper and click log"
 ],
 [
  "고객 활동에 들어온 링크 남기기",
  "Keep the incoming link in customer activity"
 ],
 [
  "Free로 시작하기",
  "Start with Free"
 ],
 [
  "광고와 인쇄물에 링크를 많이 쓰는 팀",
  "For teams that use many links in ads and print"
 ],
 [
  "Free의 모든 기능",
  "Everything in Free"
 ],
 [
  "QR 가운데 우리 로고",
  "Your own logo in the center of the QR code"
 ],
 [
  "<a class=\"btn\" href=\"https://quiry.me\">도입 문의</a>",
  "<a class=\"btn\" href=\"https://quiry.me\">Contact us about Partner</a>"
 ],
 [
  "<a class=\"btn line\" href=\"https://quiry.me\">도입 문의</a>",
  "<a class=\"btn line\" href=\"https://quiry.me\">Contact us</a>"
 ],
 [
  "<span class=\"pr num\">0원</span>",
  "<span class=\"pr num\">0 KRW</span>"
 ],
 [
  "3초 화면 링크는 클릭이 무료<small>이동 전에 quiry 화면을 3초 보여 주고 원래 주소로 갑니다</small>",
  "Clicks on 3-second screen links are free<small>A quiry screen shows for 3 seconds before the redirect to the original address</small>"
 ],
 [
  "매달 10만 크레딧<small>문의, 폼, 발송과 함께 써요</small>",
  "100,000 credits a month<small>Shared with inquiries, forms, and sending</small>"
 ],
 [
  "<span class=\"pr num\">49,000원<small>/월, VAT 별도</small></span>",
  "<span class=\"pr num\">KRW 49,000<small>/month, excl. VAT</small></span>"
 ],
 [
  "링크마다 3초 화면 끄고 바로 이동<small>바로 이동 링크는 클릭 1회에 ",
  "Turn off the 3-second screen per link and go straight through<small>Each click on a direct-redirect link costs "
 ],
 [
  "매달 100만 크레딧, 모자라면 충전<small>바로 이동 링크만 쓰면 클릭 100만 회</small>",
  "1,000,000 credits a month, top up if you run short<small>1,000,000 clicks if you only use direct-redirect links</small>"
 ],
 [
  "워크스페이스 제한 없음, 고객 연락처 10만 명",
  "No limit on workspaces, 100,000 customer contacts"
 ],
 [
  "Business의 모든 기능",
  "Everything in Business"
 ],
 [
  "<a class=\"btn\" href=\"https://quiry.me\">Business 시작하기</a>",
  "<a class=\"btn\" href=\"https://quiry.me\">Start Business</a>"
 ],
 [
  "<span class=\"pr\">별도 과금</span>",
  "<span class=\"pr\">Billed separately</span>"
 ],
 [
  "계약과 전담 지원이 필요한 기업",
  "Companies that need a contract and dedicated support"
 ],
 [
  "크레딧과 워크스페이스는 계약한 만큼",
  "Credits and workspaces as contracted"
 ],
 [
  "고객 연락처 한도 협의",
  "Customer contact limit by agreement"
 ],
 [
  "주문서 계약, 청구와 정산 협의",
  "Order-form contract, billing and settlement by agreement"
 ],
 [
  "크레딧은 이렇게 빠져요",
  "How credits are used"
 ],
 [
  "3초 화면 링크 클릭",
  "Click on a 3-second screen link"
 ],
 [
  "바로 이동 링크 클릭",
  "Click on a direct-redirect link"
 ],
 [
  "링크로 들어온 문의 대화 1건",
  "1 inquiry conversation that came in by link"
 ],
 [
  "aria-label=\"무료\"",
  "aria-label=\"Free\""
 ],
 [
  "<span>무료</span>",
  "<span>Free</span>"
 ],
 [
  "aria-label=\"1 크레딧\"",
  "aria-label=\"1 credit\""
 ],
 [
  "aria-label=\"90 크레딧\"",
  "aria-label=\"90 credits\""
 ],
 [
  "QR 스캔도 링크 클릭과 같아요. 크레딧을 다 쓰면 바로 이동 링크도 3초 화면을 거쳐 원래 주소로 가요. 링크는 멈추지 않아요.",
  "A QR scan counts the same as a link click. When credits run out, direct-redirect links also go through the 3-second screen to the original address. Links never stop."
 ],
 [
  "다음 캠페인 링크부터는<br>고객까지 이어 보세요",
  "Take your next campaign link<br>all the way to the customer"
 ],
 [
  "링크를 만들고 QR을 내려받아 보세요. 문의가 오면 어느 링크로 왔는지 고객 기록에서 보입니다.",
  "Make a link and download the QR code. When an inquiry arrives, you see in the customer record which link it came from."
 ]
];
const FAQ: [string, string][] = [
 [
  "How is it different from a URL shortener like Bitly?",
  "Click counts, regions, and devices look much the same. The difference is that when a visitor sends an inquiry or a survey, quiry link adds the link they came from to the customer record. A feature to use your own domain as the short address is not available yet."
 ],
 [
  "Is URL shortening free?",
  "Yes. On the Free plan you shorten URLs, make QR codes, and see the click log. On Free, a quiry screen shows for 3 seconds before the redirect, and those links use no credits no matter how many times they are clicked."
 ],
 [
  "What is the quiry screen on Free?",
  "When someone clicks your link, the quiry link screen shows for 3 seconds, then they go to the original address. It also shows the domain they are headed to, so visitors can proceed with confidence. Business can turn this screen off for each link and send visitors straight through, and each click on a direct-redirect link uses 1 credit."
 ],
 [
  "Do links stop when credits run out?",
  "No. Direct-redirect links also go through the 3-second screen to the original address. Once you top up, or credits refill on the 1st of next month, they go straight through again."
 ],
 [
  "Can I send visitors to a site that doesn't have the quiry install code?",
  "Yes. Clicks and UTM values are recorded wherever the link goes. Attaching the link to a customer record works only when the destination is a site with the quiry install code, a quiry form, or a quiry chat page."
 ],
 [
  "How are UTM values added?",
  "The source, medium, and campaign you pick when you make the link are added after the destination address. For common values you just choose them, and they are lowercased so your GA4 report doesn't split into two rows. If the original address already has UTM values, they are left as they are."
 ],
 [
  "How do you handle visitor privacy?",
  "IP addresses are not stored. Visitors are counted with a value that changes every day. A visitor is connected to a customer only when they leave contact details themselves in an inquiry or a survey."
 ],
 [
  "Can I change the destination after printing?",
  "Yes. You can change the destination whenever you want. The short URL and the QR code stay the same, so the business cards and posters you already printed keep working."
 ]
];

let html = LINK_LANDING_HTML;
for (const [ko, en] of PAIRS) {
  if (!html.includes(ko)) throw new Error("link 영어 랜딩: 한국어 문구를 찾지 못했습니다: " + ko.slice(0, 40));
  html = html.split(ko).join(en);
}
let i = 0;
html = html.replace(/<details( open="")?><summary>.*?<\/p><\/details>/g, (_m, open) => {
  const [q, a] = FAQ[i++];
  return `<details${open ?? ""}><summary>${q}</summary><p>${a}</p></details>`;
});
if (i !== FAQ.length) throw new Error("link 영어 랜딩: FAQ 개수가 다릅니다");
export const LINK_LANDING_HTML_EN = html;
