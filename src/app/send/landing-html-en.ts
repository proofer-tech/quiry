// send 랜딩 영어판 본문. 한국어 마크업(landing-html.ts)을 그대로 쓰고 글 조각(태그 사이의 글, aria-label, alt)만 바꾼다.
// 한국어 문구를 바꾸면 아래 표의 키도 같이 바꾼다. 빠진 문구가 있으면 불러오는 순간 오류가 난다.
// 남기는 한글은 (광고) 하나다. 영어 워크스페이스에서 보내는 광고 메일도 제목에 이 표시가 붙는다(lib/send-blocks.ts 의 AD_TAG).
import { DEFAULT_BASE_URL } from "@/lib/base-url";
import { SEED } from "@/lib/plan-table";
import { SEND_LANDING_HTML } from "./landing-html";
import { SEND_LANDING_MOTION_EN } from "./motion-text-en";

// 가격과 크레딧은 한국어판(landing/price-faq.ts)과 같은 표에서 읽는다
const PACK = SEED.appPacks.send;
const won = PACK.price_won.toLocaleString("ko-KR");
const manCredits = `${PACK.monthly_credits / 10000}만`;
const mails = PACK.monthly_credits / 10;
const manMails = `약 ${Math.floor(mails / 10000)}만 ${Math.floor((mails % 10000) / 1000)}천 통`;

const EN: Record<string, string> = {
  // 머리
  "quiry 발송": "quiry send",
  "주요 메뉴": "Main menu",
  "고객에게 보내기": "Send to customers",
  "AI로 보내기": "Send with AI",
  "법적 요건": "Legal rules",
  "도메인 연결": "Your domain",
  "요금": "Pricing",
  "자주 묻는 질문": "FAQ",
  "로그인": "Log in",
  "무료로 시작하기": "Start free",

  // 히어로
  "김서연 · 오전 8:12": "Seoyeon Kim · 8:12 AM",
  "후기 메일 잘 받았어요. 2부 자료도 받을 수 있을까요?": "Got your recap email. Could I get the slides for part 2 too?",
  "이지원 · 오전 9:03": "Jiwon Lee · 9:03 AM",
  "답장 주신 대화에 바로 올려 드릴게요.": "I'll post them right here in this thread.",
  "아직도 고객명단을": "Still exporting customers",
  "따로 받아서 넣고 계신가요?": "just to send one email?",
  "quiry 고객에 모인 연락처로 바로 메일을 보내세요.": "Email the contacts already in your quiry customer records.",
  "광고 표기와 수신 거부, 동의 확인은 보낼 때마다 quiry가 챙겨요.": "On every send, quiry handles the ad label, the unsubscribe link, and the consent check.",
  "받는 사람이 보는 메일": "See how it works",
  "우리 도메인을 인증하면 바로 보내요. 매달 메일 1만 통 분량이 무료예요.": "Verify your domain and start sending. 10,000 emails a month are free.",
  "태그로 고른 212명 중 광고 동의가 없거나 수신을 거부한 사람이 빠져 148명에게 광고 메일을 예약하고, 보낸 뒤 열람과 클릭, 받은 문의로 들어온 답장을 보는 모습":
    "Out of 212 people picked by tag, those without ad consent or who unsubscribed drop out, an ad email is scheduled to 148 people, and after sending you see opens, clicks, and replies arriving in the inbox",
  "새 메일": "New email",
  "프루퍼": "Proofer",
  "일반": "General",
  "광고": "Ad",
  "(광고)": "(광고)",
  " 12월 with CTO 얼리버드, 이번 주 금요일까지": " with CTO December early bird ends this Friday",
  "받는 사람 · 태그 with CTO 참석자": "To · tag: with CTO attendees",
  "212명": SEND_LANDING_MOTION_EN.people(212),
  "광고 동의 없음": "No ad consent",
  "재확인 필요": "Needs reconfirmation",
  "수신 거부": "Opted out",
  "반송된 주소": "Bounced addresses",
  "실제로 보낼 인원": "Will receive",
  "148명": SEND_LANDING_MOTION_EN.people(148),
  "12월 15일 08:00에 보내기": "Send Dec 15, 08:00",
  "보낸 메일": "Sent email",
  "12월 15일 08:00 · 148명에게": "Dec 15, 08:00 · to 148 people",
  "열람": "Opens",
  "클릭": "Clicks",
  "답장": "Replies",
  "답장은 받은 문의 대화가 돼요": "Replies become chats in your inbox",
  "김서연": "Seoyeon Kim",
  "2부 자료도 받을 수 있을까요?": "Could I get the part 2 slides?",
  "이도윤": "Doyoon Lee",
  "다음 회차에 저희 팀 사례도 발표하고 싶어요": "Our team would like to speak next time",
  "박하늘": "Haneul Park",
  "회사 메일로 받고 싶은데 바꿀 수 있나요?": "Can you send these to my work email?",
  "대화 열기": "Open chat",
  "다시 보기": "Replay",

  // 사용 방법
  "고객 기록에서 보내고": "Send from the customer record.",
  "고객 기록으로 돌아와요": "Results come back to it.",
  "문의, 설문, 링크로 쌓인 기록으로 받을 사람을 고르고, 보낸 메일의 열람과 클릭, 답장은 다시 그 고객의 기록에 남아요.":
    "Pick recipients from what your inbox, surveys, and links have recorded. Opens, clicks, and replies go back to that customer's record.",
  "고를 때": "Choosing",
  "with CTO 참석자": "with CTO attendee",
  "2026 · 10회차": "2026 · Session 10",
  "문의": "Inquiry",
  "11회차 일정이 궁금해요": "When is session 11?",
  "설문": "Survey",
  "11회차 미리 신청": "Session 11 pre-registration",
  "링크": "Link",
  "명함 QR로 들어옴": "Came from a business card QR",
  "동의": "Consent",
  "마케팅 메일 · 20261214-1": "Marketing email · 20261214-1",
  "받을 사람은": "Choose recipients",
  "이 기록으로 골라요": "from these records",
  "태그, 설문 응답, 들어온 링크로 조건을 걸어요. 동의가 없거나 수신을 거부한 사람은 보내기 전에 빠져요.":
    "Filter by tag, survey answer, or the link they came through. People without consent or who unsubscribed drop out before sending.",
  "쓸 때": "Writing",
  " 11회차 얼리버드, 이번 주 금요일까지": " Session 11 early bird ends this Friday",
  "서연": "Seoyeon",
  " 님, ": ", thanks for pre-registering for ",
  "11회차": "session 11",
  " 미리 신청해 주셔서 자리를 먼저 열었어요.": ". Your seat is open first.",
  "금요일까지 신청하면 얼리버드 가격이 적용돼요.": "Sign up by Friday to get the early bird price.",
  "얼리버드 신청하기": "Get the early bird",
  "수신을 원하지 않으시면 ": "Don't want these emails? ",
  "를 눌러 주십시오.": ".",
  "고객마다": "Each customer gets",
  "다른 메일이 가요": "their own email",
  "이름, 회사, 신청 회차 같은 값이 받는 사람마다 바뀌어요. 자주 쓰는 메일은 템플릿으로 저장해요.":
    "Name, company, session, and other values change for each recipient. Save the emails you reuse as templates.",
  "보낸 뒤": "After sending",
  "고객 활동": "Customer activity",
  "메일 받음 · 11회차 얼리버드": "Email received · Session 11 early bird",
  "열어 봄": "Opened",
  "클릭 · 얼리버드 신청하기": "Clicked · Get the early bird",
  "답장 · 받은 문의로": "Replied · to the inbox",
  "반응은": "Every response lands",
  "같은 기록에 쌓여요": "on the same record",
  "열람과 클릭은 고객 활동에 남고, 답장은 받은 문의에서 그 고객과 나누던 대화로 이어져요.":
    "Opens and clicks show in customer activity. A reply continues your conversation with that customer in the inbox.",
  "다른 메일 도구를 쓰던 때는": "Back when you used another email tool",
  "내려받아 다시 올리던 명단": "Lists exported and re-uploaded",
  "문의한 고객을 CSV로 내려받아 메일 도구에 올렸습니다.": "You exported the people who wrote in as CSV and uploaded it to the email tool.",
  "손으로 붙이던 (광고)": "(광고) labels typed by hand",
  "제목 앞 표기와 아래 회사 정보를 메일마다 확인했습니다.": "You checked the subject label and the company details on every email.",
  "찾을 수 없던 동의 날짜": "Consent dates nobody could find",
  "언제 무엇에 동의했는지 물어보면 보여 줄 기록이 없었습니다.": "When someone asked what they agreed to and when, you had nothing to show.",
  "개인 메일함에 쌓이던 답장": "Replies stuck in personal inboxes",
  "고객이 답장해도 고객 기록에는 남지 않았습니다.": "Customers replied, and none of it reached their records.",
  "메일도 고객 기록에서 보내세요": "Send email from the customer record too",

  // MCP
  "MCP로 보내기": "Send over MCP",
  "메일은 AI에게": "Just ask your AI",
  "말로 맡기세요": "to write the email",
  "MCP를 지원하는 AI 도구라면 어디서든 quiry 발송을 연결해 쓸 수 있어요. 말로 부탁하면 받는 사람을 고르고 초안을 써서 워크스페이스 멤버에게 시험 메일까지 보내 줘요. 시험 메일은 크레딧이 빠지지 않고, 멤버가 아닌 주소가 하나라도 섞이면 아무에게도 가지 않아요. 실제로 보내거나 예약하는 일은 보내기 권한이 있는 토큰으로만 하고, 그 전에 받는 사람 수와 빠진 사람을 알려 줘요.":
    "Connect quiry send to any AI tool that supports MCP. Ask in plain words and it picks recipients, writes a draft, and sends a test to your workspace members. Test emails use no credits, and if even one address isn't a member, nothing goes out. Actually sending or scheduling takes a token with send permission, and before that you're told how many will receive it and how many were left out.",
  "MCP를 지원하는 다른 도구": "Other tools that support MCP",
  "AI로 보내는 방법": "Ways to send with AI",
  "AI에게 부탁": "Ask your AI",
  "쓰는 도구": "Tools used",
  "복사": "Copy",
  "quiry 발송으로 ": "Using quiry send, write to customers tagged ",
  " 태그 고객에게 ": " an ",
  "얼리버드": "early bird",
  " 광고 메일을 써 줘. ": " advertising email. Send a test to ",
  " 로 시험 메일부터 보내고, 내가 괜찮다고 하면 ": " first, and once I approve, schedule it for ",
  "12월 15일 오전 8시": "December 15 at 8 AM",
  "에 예약해 줘.": ".",
  "// 쓰고 고치기 (send.write)": "// write and edit (send.write)",
  "// 보내기와 예약 (send.deliver)": "// send and schedule (send.deliver)",
  "// 보기 (send.read)": "// view (send.read)",
  "// 도메인과 동의": "// domains and consent",
  "AI 도구에 광고 메일을 부탁하자 초안을 만들고 시험 메일을 보낸 뒤, 받는 사람 수와 빠진 사람을 알리고 예약하는 대화":
    "A chat where an AI tool is asked for an ad email, drafts it, sends a test, reports how many will receive it and how many were left out, and schedules it",
  "11회차 미리 신청한 고객에게 얼리버드 광고 메일 써서 나한테 먼저 보내 줘.": "Write an early bird ad email to the session 11 pre-registrants and send it to me first.",
  "초안을 만들고 jiwon@proofer.tech 로 시험 메일을 보냈어요. 받는 사람은 148명이고, 광고 동의가 없거나 수신을 거부한 64명은 빠졌어요. 예약할까요?":
    "I drafted it and sent a test to jiwon@proofer.tech. 148 people will receive it, and 64 without ad consent or who unsubscribed were left out. Schedule it?",
  "응, 월요일 아침 8시에 예약해 줘.": "Yes, schedule it for Monday at 8 AM.",
  "12월 15일 (월) 08:00에 148명에게 보내도록 예약했어요.": "Scheduled to 148 people for Monday, December 15 at 08:00.",

  // 법과 도메인
  "정보통신망법 대응": "Korea's Network Act",
  "지켜야 하는 것들은": "The rules you have to follow,",
  "quiry가 챙겨볼게요": "handled by quiry",
  "동의 확인부터 수신 거부, 광고 표기, 동의 기록까지 보내는 흐름 안에 들어 있어요. 메일마다 따로 확인할 필요가 없어요.":
    "Consent checks, unsubscribes, the ad label, and consent records are part of sending. They follow Korean law (the Network Act), plus quiry's own night-time limit for email. quiry doesn't check your email against other countries' laws, such as CAN-SPAM or GDPR.",
  "동의가 없거나 수신을 거부한 사람, 반송된 주소는 보내기 전에 빠져요": "People without consent, unsubscribes, and bounced addresses are removed before sending",
  "누르면 바로 끝나는 수신 거부, 거부한 기록은 고객에 남아요": "One-click unsubscribe, recorded on the customer",
  "광고 메일은 제목 앞 (광고)와 메일 아래 보내는 쪽 회사 정보": "Ad emails get (광고), Korean for \"advertisement\", before the subject and your company details at the bottom",
  "밤 9시부터 아침 8시까지는 야간 광고에 동의한 사람에게만 (법이 아닌 quiry 정책)": "From 9 PM to 8 AM Korea time, ads go only to people who agreed to night-time ads (quiry policy, not law)",
  "처음 보내는 광고는 보내는 쪽 책임을 한 번 확인": "Before your first ad, you confirm the sender's responsibility once",
  "언제 어느 버전에 동의했는지 quiry 약관과 동의에 남아요": "quiry Terms and consent records when each person agreed, and to which version",
  "동의 처리 결과 통지와 2년 재확인 메일은 Business에서 자동으로": "Consent result notices and two-year reconfirmation emails are automatic on Business",
  "받는 사람이 보는 광고 메일: 제목 앞 (광고), 아래 보내는 쪽 정보와 수신 거부 링크":
    "The ad email as recipients see it: (광고) before the subject, sender details and an unsubscribe link at the bottom",
  "오전 8:00": "8:00 AM",
  "서연 님, 안녕하세요.": "Hi Seoyeon,",
  "(주)프루퍼 · 서울특별시 강남구 · news@proofer.tech": "Sender: Proofer Inc. · Gangnam-gu, Seoul · news@proofer.tech",
  "quiry 발송으로 보냈어요": "Sent with quiry Send",
  "(광고) 자동": "(광고) added",
  "보내는 쪽 정보": "Sender details",
  "원클릭 수신 거부": "One-click unsubscribe",
  "보내는 주소는": "Send from",
  "우리 도메인으로": "your own domain",
  "hello@우리회사.com 처럼 우리 도메인 주소로 보내요. 이 DNS 업체를 쓰면 버튼 한 번으로 값이 들어가고, 다른 곳은 값을 한 번에 복사해 붙여 넣어요.":
    "Send from an address on your domain, like hello@yourcompany.com. With these DNS providers, one button adds the records. With others, copy them all at once and paste.",
  "DNS 넣는 방법": "How to add DNS records",
  "자동으로 넣기": "Add automatically",
  "직접 넣기": "Add by hand",
  "도메인을 넣으면 쓰는 DNS 업체를 알아봐요. 지원하는 곳이면 ": "Enter your domain and quiry finds your DNS provider. If it's supported, choose ",
  "를 눌러 그 업체에서 허용만 하면 돼요. 값이 들어가면 quiry가 인증까지 확인하고 알려 드려요.":
    " and approve it at the provider. Once the records are in, quiry checks verification and lets you know.",
  "전부 복사": "Copy all",
  "; DKIM, 꼭 넣어요": "; DKIM, required",
  "; DMARC, 넣으면 스팸함에 덜 가요": "; DMARC, helps keep mail out of spam",
  "도메인 인증 카드와 그 도메인 주소로 만든 보내는 사람": "A domain verification card and a sender address on that domain",
  "인증됨": "Verified",
  "CNAME 3줄": "3 CNAME records",
  "꼭 필요": "Required",
  "TXT 1줄": "1 TXT record",
  "권장": "Recommended",
  "고급 설정에서 켤 때만": "Only if turned on in advanced settings",
  "선택": "Optional",
  "보내는 사람": "Sender",
  "사이트 프루퍼": "Site: Proofer",
  "답장은 받은 문의로": "Replies go to the inbox",

  // 요금과 FAQ
  "매달 메일 1만 통 분량을": "Send 10,000 emails",
  "무료로 보내 보세요": "a month for free",
  "quiry 문의": "quiry Inbox",
  "를 쓰는 팀은 지금 워크스페이스와 요금제 그대로 씁니다.": ". Already using any of these? Keep your current workspace and plan.",
  "0원": "KRW 0",
  "고객에게 처음 메일을 보내 보는 팀": "For teams sending their first customer emails",
  "매달 10만 크레딧": "100,000 credits a month",
  "메일만 보내면 1만 통": "Email only: 10,000 messages",
  "우리 도메인 1개, 사이트마다 보내는 사람": "1 domain of your own, a sender for each site",
  "템플릿과 치환자, 열람·클릭·답장 기록": "Templates, merge fields, and open, click, and reply tracking",
  "광고 표기, 수신 거부, 동의 확인": "Ad label, unsubscribe, consent check",
  "메일 아래 quiry 표시": "quiry line below each email",
  "\"quiry 발송으로 보냈어요\" 한 줄": "One line: \"Sent with quiry Send\"",
  "Free로 시작하기": "Start with Free",
  [`${won}원`]: `KRW ${won}`,
  "/월, VAT 별도": "/month, excl. VAT",
  "소식과 광고를 자주 보내는 팀": "For teams that send news and ads often",
  "Free의 모든 기능": "Everything in Free",
  [`매달 ${manCredits} 크레딧, 모자라면 충전`]: `${PACK.monthly_credits.toLocaleString("en-US")} credits a month, top up if you run short`,
  [`메일만 보내면 ${manMails}`]: `Email only: about ${mails.toLocaleString("en-US")} messages`,
  "고객 연락처 10만 명": "100,000 customer contacts",
  "메일 아래 quiry 표시 끄기": "Turn off the quiry line",
  "문자 발송(준비 중)": "Text messaging (coming soon)",
  "SMS, LMS, 알림톡": "SMS, LMS, KakaoTalk Alimtalk",
  "Business 시작하기": "Start Business",
  "다른 앱도 쓴다면 Business+": "Using other apps too? Business+",
  "별도 과금": "Custom pricing",
  "계약과 전담 지원이 필요한 기업": "For companies that need a contract and dedicated support",
  "Business+의 모든 기능": "Everything in Business+",
  "크레딧과 워크스페이스는 계약한 만큼": "Credits and workspaces as contracted",
  "보내는 양과 도메인 수를 규모에 맞춰": "Sending volume and domains sized to you",
  "여러 사이트를 묶은 보내는 사람": "One sender across several sites",
  "주문서 계약, 청구와 정산 협의": "Order-form contract, billing terms by agreement",
  "도입 문의": "Contact us",
  "크레딧": "Credits",
  "남은 크레딧이 모자라면 발송은 시작하기 전에 멈춰요. Business는 충전하면 바로 보낼 수 있고, 다음 달 1일에 크레딧이 다시 채워져요. API와 MCP는 크레딧이 빠지지 않아요.":
    "If you don't have enough credits, a send stops before it starts. On Business you can top up and send right away, and credits refill on the 1st of each month. API and MCP use no credits.",
  "도입 전에": "Before you start,",
  "뉴스레터 도구와 뭐가 다른가요?": "How is this different from a newsletter tool?",
  "편집기와 발송 결과는 비슷하게 갖췄습니다. quiry 발송은 문의, 설문, 링크로 만난 고객 기록에서 바로 받는 사람을 고르기 때문에 명단을 옮겨 담지 않습니다. 고객이 답장하면 받은 문의에 대화가 열리고, 받은 메일과 클릭은 고객 활동에 남습니다.":
    "The editor and send reports are much the same. The difference is that quiry send picks recipients straight from the records of customers you met through inquiries, surveys, and links, so there is no list to move. A reply opens a chat in your inbox, and received emails and clicks stay in customer activity.",
  "광고 메일과 일반 메일은 어떻게 다른가요?": "What's the difference between ad and general email?",
  "메일마다 둘 중 하나를 고릅니다. 광고는 수신에 동의한 사람에게만 가고, 제목 앞 (광고)와 아래 보내는 쪽 정보, 수신 거부 링크가 붙습니다. 일반은 서비스 공지나 신청 확인처럼 광고가 아닌 안내라 동의 없이 보내지만, 본문에 홍보가 섞이면 보내기 전에 알려 드립니다.":
    "You choose one for every email. Ad email goes only to people who agreed to receive it, with (광고) before the subject and sender details and an unsubscribe link below. General email is for notices that aren't ads, such as service updates or sign-up confirmations, and needs no consent. If promotion slips into it, you're warned before sending.",
  "수신 동의는 어디서 받나요?": "Where do I collect consent?",
  "quiry 약관과 동의에서 동의 문구를 버전으로 관리하고, quiry 설문과 문의 위젯, 사이트 동의 체크로 받습니다. 고객마다 언제 어느 버전에 동의했는지 남습니다. 광고를 보내려면 약관과 동의를 함께 켭니다.":
    "quiry Terms and consent keeps versions of your consent text, and you collect consent through quiry surveys, the inquiry widget, or a checkbox on your site. Each customer's record shows when they agreed and to which version. Turn on Terms and consent to send ads.",
  "밤에도 광고를 보낼 수 있나요?": "Can I send ads at night?",
  "밤 9시부터 아침 8시 사이에는 야간 광고에도 따로 동의한 사람에게만 갑니다. 예약 시각이 이 시간대라면 아침으로 미루거나 야간 동의가 없는 사람을 빼고 보낼 수 있습니다. 메일의 야간 제한은 법이 아니라 quiry 정책입니다.":
    "Between 9 PM and 8 AM Korea time, ads go only to people who also agreed to night-time ads. If your scheduled time falls in that window, you can move it to the morning or send without the people who haven't agreed. The night limit for email is a quiry policy, not a legal rule.",
  "우리 도메인이 꼭 있어야 하나요?": "Do I need my own domain?",
  "네. 고객에게 가는 메일은 인증한 우리 도메인 주소로만 나갑니다. 인증 전에도 작성 중인 메일을 워크스페이스 멤버에게 시험 발송할 수 있고, 크레딧은 빠지지 않습니다.":
    "Yes. Email to customers goes out only from an address on a domain you've verified. Before verifying, you can still send a test of your draft to workspace members, and it uses no credits.",
  "크레딧을 다 쓰면 어떻게 되나요?": "What happens when I run out of credits?",
  "80%를 쓰면 미리 알려 드립니다. 남은 크레딧보다 많이 보내는 발송은 시작하기 전에 멈춥니다. Business에서는 충전하면 바로 보낼 수 있고, Free는 다음 달 1일에 크레딧이 다시 채워집니다.":
    "We let you know when you've used 80%. A send larger than your remaining credits stops before it starts. On Business you can top up and send right away. On Free, credits refill on the 1st of next month.",
  "문자도 보낼 수 있나요?": "Can I send text messages?",
  "아직 보낼 수 없습니다. 문자(SMS, LMS, 알림톡) 발송은 준비 중이고, 지금은 메일만 보냅니다.":
    "Not yet. Text messaging (SMS, LMS, KakaoTalk Alimtalk) is coming soon. For now, quiry send sends email only.",
  "다음 소식은": "Send your next update",
  "고객 기록에서 보내 보세요": "from your customer records",
  "도메인을 인증하고 멤버에게 시험 메일부터 보내 보세요. 고객이 답장하면 받은 문의에서 이어집니다.":
    "Verify your domain and send a test to your team first. When customers reply, the conversation continues in your inbox.",
};

const tr = (s: string) => {
  if (!/[가-힣]/.test(s)) return s;
  const en = EN[s];
  if (en === undefined) throw new Error("send 영어 랜딩: 영어 문구가 없습니다: " + s);
  return en;
};

// 메일 아래 링크의 "수신 거부"는 동작이라 먼저 바꾼다. 발송 전 인원 표의 "수신 거부"는 제외 사유라 표의 말을 쓴다
export const SEND_LANDING_HTML_EN = SEND_LANDING_HTML.replaceAll("<u>수신 거부</u>", "<u>Unsubscribe</u>")
  // 다른 랜딩으로 가는 링크는 영어 주소로
  .replace(/href="(https:\/\/(?:form\.|link\.)?quiry\.me)"/g, 'href="$1/en"')
  .replace(`href="${DEFAULT_BASE_URL}/#pricing"`, `href="${DEFAULT_BASE_URL}/en#pricing"`)
  .replace(/>([^<>]+)</g, (_m, s: string) => `>${tr(s)}<`)
  .replace(/\b(aria-label|alt)="([^"]*)"/g, (_m, name: string, s: string) => `${name}="${tr(s)}"`);
