// term 랜딩 영어판 본문. 한국어 마크업(landing-html.ts)을 그대로 쓰고 글 조각(태그 사이의 글, aria-label, data-type)만 바꾼다.
// 문구의 단일 출처는 docs/term-landing-en.md 다. 한국어 문구를 바꾸면 아래 표의 키도 같이 바꾼다. 빠진 문구가 있으면 불러오는 순간 오류가 난다.
import { DEFAULT_BASE_URL } from "@/lib/base-url";
import { SEED, planLimit } from "@/lib/plan-table";
import { TERM_LANDING_HTML } from "./landing-html";

// 가격, 크레딧, 연락처 한도는 한국어판(landing/price-faq.ts)과 같은 표에서 읽는다
const man = (n: number) => `${n / 10000}만`;
const en = (n: number) => n.toLocaleString("en-US");
const PACK = SEED.appPacks.term;
const FREE = SEED.plans.free.monthly_credits!;
const CONTACTS = planLimit({ plan: "free", app_packs: ["term"] }, "contact_limit")!;

const EN: Record<string, string> = {
  // 머리
  "quiry 약관과 동의": "quiry Terms and consent",
  "주요 메뉴": "Main menu",
  "약관과 동의 기록": "Consent records",
  "AI로 붙이기": "Add with AI",
  "요금": "Pricing",
  "자주 묻는 질문": "FAQ",
  "로그인": "Log in",
  "무료로 시작하기": "Start free",

  // 히어로
  "김서연 · 오후 1:52": "Seoyeon Kim · 1:52 PM",
  "이용약관에 동의하고 가입했어요": "I agreed to the terms of service and signed up",
  "이지원 · 오후 2:14": "Jiwon Lee · 2:14 PM",
  "12월 14일 약관으로 받은 동의네요.": "So that consent was given under the Dec 14 terms.",
  "약관은 올렸는데": "Your terms are online.",
  "동의 기록은 남아 있나요?": "Is there a record of consent?",
  "약관 페이지와 동의 체크를 사이트에 붙이세요.": "Add a terms page and consent checkboxes to your site.",
  "누가 언제 어느 버전에 동의했는지 고객마다 남아요.": "Each customer's record shows who agreed to which version, and when.",
  "예시 약관 열어 보기": "See sample terms",

  // 데모
  "회원가입 화면에서 체크한 동의가 quiry 고객 기록에 약관 버전과 함께 남은 모습": "A consent checked on a sign-up screen, saved to the quiry customer record with the version of the terms",
  "회원가입": "Sign up",
  "이름": "Name",
  "김서연": "Seoyeon Kim",
  "이메일": "Email",
  "이용약관": "Terms of service",
  "전문 보기": "View full text",
  "개인정보 수집·이용 동의": "Personal data collection and use",
  "마케팅·광고 정보 수신(메일)": "Marketing and advertising information (email)",
  "가입하기": "Sign up",
  "수신 동의": "Consent",
  "항목": "Item",
  "상태": "Status",
  "동의한 버전": "Version consented",
  "동의함": "Consented",
  "이력": "History",
  "동의 · 이용약관": "Consent · Terms of service",
  "동의 · 마케팅·광고 정보 수신(메일)": "Consent · Marketing and advertising information (email)",
  "2026. 12. 20 13:52 · 문구 20261214-1 · 위젯 · hanbit.kr/signup": "Dec 20, 2026, 1:52 PM · Text 20261214-1 · Widget · hanbit.kr/signup",
  "2026. 12. 20 13:52 · 문구 20261210-1 · 위젯 · hanbit.kr/signup": "Dec 20, 2026, 1:52 PM · Text 20261210-1 · Widget · hanbit.kr/signup",
  "다시 보기": "Replay",

  // 장면 셋
  "약관을 쓰고": "From writing terms",
  "동의를 받기까지": "to collecting consent",
  "약관 쓰기": "Write the terms",
  "템플릿 초안을 고쳐": "Edit a template draft",
  "약관을 배포합니다": "and publish your terms",
  "개인정보 수집·이용과 광고 수신 동의는 템플릿 초안으로 시작합니다. 이용약관은 직접 쓰거나 쓰던 AI에게 초안을 맡깁니다. 배포하면 공개 주소가 생깁니다.": "Personal data and advertising consent start from template drafts. Write your terms of service yourself, or have the AI you already use draft them. Publishing gives you a public address.",
  "약관과 동의": "Terms and consent",
  "템플릿에서 추가": "Add from template",
  "현재 버전": "Current version",
  "동의한 고객": "Customers who agreed",
  "야간 광고 수신 동의": "Night-time advertising",
  "초안": "Draft",
  "1,640명": "1,640",
  "1,902명": "1,902",
  "1,284명": "1,284",
  "동의 받기": "Collect consent",
  "보던 화면 위에서": "Read and agree",
  "약관을 읽고 동의합니다": "without leaving the page",
  "전문 보기를 누르면 약관이 모달로 열립니다. 고객이 체크를 켜면 동의로, 끄면 철회로 남습니다. 약관 버전과 시각, 받은 곳도 함께 저장합니다.": "\"View full text\" opens the terms in a modal. Checking the box records consent, and unchecking it records a withdrawal. The version, the time, and where it was received are saved with it.",
  "20261214-1 · 2026. 12. 14 시행": "20261214-1 · Effective Dec 14, 2026",
  "제1조 (목적)": "Article 1 (Purpose)",
  "이 약관은 한빛이 제공하는 채용 대행 서비스의 이용 조건을 정합니다.": "These terms set out the conditions for using the recruiting service that Hanbit provides.",
  "제2조 (신청과 확정)": "Article 2 (Applications and confirmation)",
  "신청은 신청서를 제출한 때 접수되고, 회사가 확정 메일을 보낸 때 확정됩니다.": "An application is received when the form is submitted and is confirmed when the company sends a confirmation email.",
  "제3조 (취소와 환불)": "Article 3 (Cancellation and refunds)",
  "시작 7일 전까지 취소하면 전액을 환불합니다.": "Cancel at least 7 days before the start date for a full refund.",
  "이전 버전 보기 · 공개 주소에서 열기": "See past versions · Open the public page",
  "quiry 약관과 동의로 게시": "Published with quiry Terms and consent",
  "약관 바꾸기": "Change the terms",
  "약관이 바뀌면": "When terms change,",
  "동의한 고객에게 알립니다": "tell the people who agreed",
  "새 버전을 배포할 때 알리기를 고르면 시행 7일 전에 메일이 나갑니다. 고객에게 불리한 변경은 30일 전에 나갑니다. 바뀐 조항은 메일에 저절로 들어갑니다.": "Choose to notify when you publish a new version, and the email goes out 7 days before it takes effect. Changes that are unfavorable to customers go out 30 days before. The changed clauses are added to the email automatically.",
  "[한빛] 이용약관 내용이 바뀝니다": "[Hanbit] Terms of service is changing",
  "한빛 · 2027. 1. 8 오전 10:00": "Hanbit · Jan 8, 2027, 10:00 AM",
  "2027. 1. 15 부터 한빛 이용약관 내용이 바뀝니다.": "Hanbit Terms of service changes on Jan 15, 2027.",
  "바뀐 조항 · 제3조 (취소와 환불)": "Changed sections · Article 3 (Cancellation and refunds)",
  "기존": "Before",
  "변경": "Now",
  "시작 3일 전까지 취소하면 전액을 환불합니다.": "Cancel at least 3 days before the start date for a full refund.",
  "새 약관 전문 보기": "Read the full new terms",
  "이전 약관과 비교해 보기": "Compare with the previous terms",

  // 큰 글자 띠
  "약관을 코드에 적어 두던 때는": "Back when your terms lived in the code",
  "코드에 박혀 있던 약관": "Terms stuck in code",
  "문구 하나를 고치려고 사이트를 다시 배포했습니다.": "To fix one sentence, you redeployed the site.",
  "덮어써서 없어진 문구": "Old text written over",
  "고객이 가입할 때 본 약관을 찾을 수 없었습니다.": "You couldn't find the terms a customer saw at sign-up.",
  "체크만 받던 동의": "Only a checked box",
  "누가 언제 동의했는지 물으면 보여 줄 기록이 없었습니다.": "Asked who agreed and when, you had no record to show.",
  "손으로 쓰던 변경 안내": "Change notices by hand",
  "바뀐 조항을 하나씩 찾아 메일에 옮겨 적었습니다.": "You found each changed clause and copied it into an email.",
  "이제 버전마다 남습니다": "Now every version is kept",

  // 코딩 AI로 붙이기
  "코딩 AI로 붙이기": "Add with a coding AI",
  "바이브코딩 사이트에": "Add terms and consent",
  "약관과 동의 붙이기": "to your vibe-coded site",
  "Cursor, Claude Code, Lovable로 만든 사이트라면 아래 문장을 코딩 AI에 보내세요. 가입 화면에 동의 체크를 두고 사이트 아래쪽에 약관 링크를 달아 줍니다.": "If you built your site with Cursor, Claude Code, or Lovable, send the sentence below to your coding AI. It puts consent checkboxes on the sign-up screen and a link to your terms at the bottom of the site.",
  "넣는 방법": "How to add it",
  "AI에게 부탁": "Ask the AI",
  "코드로 넣기": "Add with code",
  "복사": "Copy",
  " 를 읽고 quiry 약관과 동의 모듈을 붙여 줘. 가입 폼 아래에 ": " and add the quiry Terms and consent module. Put ",
  " 동의 체크를 두고, 푸터에 ": " consent checkboxes under the sign-up form, and a ",
  " 약관 링크를 달아 줘. 로그인한 회원이면 누구인지 quiry에 알려 줘.": " terms link in the footer. If a member is logged in, tell quiry who they are.",
  "&lt;!-- 설치 코드의 data-modules 에 term 을 더해요 --&gt;": "&lt;!-- Add term to data-modules in your install code --&gt;",
  "&lt;!-- 가입 폼: 동의 체크 --&gt;": "&lt;!-- Sign-up form: consent checkboxes --&gt;",
  "&lt;!-- 푸터: 약관 열기 --&gt;": "&lt;!-- Footer: open the terms --&gt;",
  "  개인정보 수집·이용&lt;/a&gt;": "  Personal data collection and use&lt;/a&gt;",
  "가입 화면에 붙은 동의 체크와 사이트 아래쪽 약관 링크": "Consent checkboxes on a sign-up screen and terms links at the bottom of the site",
  "비밀번호": "Password",
  "한빛": "Hanbit",
  "개인정보 수집·이용": "Personal data collection and use",

  // 요금, 크레딧
  "약관과 동의 기록은": "Start your terms and consent records",
  "무료로 시작하세요": "for free",
  "0원": "KRW 0",
  "처음 약관과 동의를 붙이는 팀": "Teams adding terms and consent for the first time",
  [`매달 ${man(FREE)} 크레딧`]: `${en(FREE)} credits a month`,
  [`동의만 기록하면 ${man(FREE)} 건`]: `Consent records only: ${en(FREE)}`,
  "약관 작성, 버전 관리, 공개 주소": "Write terms, manage versions, public address",
  "기본 템플릿 4개": "4 default templates",
  "개인정보 수집·이용, 광고 메일, 광고 문자, 야간 광고": "Personal data collection and use, marketing email, marketing text, night-time advertising",
  "동의 체크와 약관 모달, 레이어, 끼워 넣기": "Consent checkboxes, plus terms as a modal, full layer, or embed",
  "고객마다 동의 이력과 CSV 내려받기": "Consent history for each customer, with CSV download",
  "약관 아래 quiry 표시": "quiry mark under your terms",
  "Free로 시작하기": "Start with Free",
  [`${PACK.price_won.toLocaleString("ko-KR")}원`]: `KRW ${en(PACK.price_won)}`,
  "/월, VAT 별도": "/month, excl. VAT",
  "동의를 받고 기록을 관리하는 팀": "Teams collecting consent and managing the records",
  "Free의 모든 기능": "Everything in Free",
  [`매달 ${man(PACK.monthly_credits)} 크레딧, 모자라면 충전`]: `${en(PACK.monthly_credits)} credits a month, top up if you run short`,
  [`동의만 기록하면 ${man(PACK.monthly_credits)} 건`]: `Consent records only: ${en(PACK.monthly_credits)}`,
  [`고객 연락처 ${man(CONTACTS)} 명`]: `${en(CONTACTS)} customer contacts`,
  "약관 아래 quiry 표시 끄기": "Turn off the quiry mark under your terms",
  "처리 결과 통지와 2년 재확인 자동 발송": "Automatic result notices and 2-year reconfirmation",
  "quiry 발송을 함께 켜야 나갑니다": "Sent only with quiry send turned on too",
  "Business 시작하기": "Start Business",
  "다른 앱도 쓴다면 Business+": "Using other apps too? Business+",
  "별도 과금": "Billed separately",
  "계약과 전담 지원이 필요한 기업": "Companies that need a contract and dedicated support",
  "Business+의 모든 기능": "Everything in Business+",
  "크레딧과 워크스페이스는 계약한 만큼": "Credits and workspaces as contracted",
  "고객 연락처 한도 협의": "Customer contact limit by agreement",
  "주문서 계약, 청구와 정산 협의": "Order-form contract, billing and settlement terms by agreement",
  "도입 문의": "Contact us",
  "크레딧": "Credits",
  "동의 기록 1건에 1크레딧이 빠져요. API와 MCP 호출에는 크레딧이 빠지지 않아요. 크레딧을 다 써도 동의와 철회는 그대로 저장돼요. 저장한 기록은 충전하거나 다음 달 1일이 되면 먼저 온 순서로 볼 수 있어요.": "Each consent record uses 1 credit. API and MCP calls use no credits. Consent and withdrawals are still saved when credits run out. Topping up or the 1st of next month lets you see the saved records, in the order they arrived.",

  // 자주 묻는 질문
  "도입 전에": "Before you start.",
  "바이브코딩으로 만든 사이트의 약관은 어떻게 만드나요?": "How do I create terms for a vibe-coded site?",
  "quiry 약관과 동의에서 템플릿 초안을 고치거나 직접 써서 배포합니다. 그다음 코딩 AI에게 설치 문장을 보내면 가입 화면에 동의 체크가, 사이트 아래쪽에 약관 링크가 붙습니다. Cursor, Claude Code, Lovable, v0로 만든 사이트에 같은 방법으로 붙입니다.": "In quiry Terms and consent, edit a template draft or write your own, then publish it. Next, send the install sentence to your coding AI, and it adds consent checkboxes to the sign-up screen and a terms link at the bottom of the site. It works the same way for sites built with Cursor, Claude Code, Lovable, or v0.",
  "바이브코딩으로 만든 작은 사이트에도 약관이 필요한가요?": "Does a small vibe-coded site need terms too?",
  "회원가입이나 문의로 이름과 이메일을 받는다면 개인정보를 어떻게 쓰는지 알려야 합니다. 광고 메일이나 문자를 보내려면 수신 동의도 따로 받아야 합니다. 두 가지 동의 문구는 기본 템플릿에 들어 있습니다.": "If you take names and emails through sign-up or inquiries, you need to say how you use that personal data. To send advertising email or text, you also need separate consent. The wording for both is in the default templates.",
  "이용약관도 템플릿이 있나요?": "Is there a template for terms of service?",
  "기본 템플릿은 개인정보 수집·이용, 광고 메일 수신, 광고 문자 수신, 야간 광고 수신입니다. 이용약관은 직접 만들기로 씁니다. 쓰던 AI에 quiry를 연결하면 AI가 쓴 초안을 바로 저장할 수 있습니다. 템플릿과 초안은 사업에 맞게 고친 뒤 배포해 주세요.": "The default templates are personal data collection and use, marketing email, marketing text, and night-time advertising. Write terms of service with \"Create your own\". If you connect quiry to the AI you already use, you can save its draft right away. Adapt templates and drafts to your business before you publish.",
  "약관을 바꾸면 먼저 동의한 고객은 어떻게 되나요?": "If I change my terms, what happens to customers who already agreed?",
  "그 고객의 기록에는 동의할 때 본 버전이 그대로 남습니다. 지난 버전도 같은 주소에서 계속 볼 수 있습니다. 고객 목록에서 지난 버전에 동의한 사람만 골라 새로 동의를 받을 수도 있습니다.": "Their records keep the version they saw when they agreed. Past versions stay available at the same address. In the customer list you can also pick only the people who agreed to an old version and ask them again.",
  "전에 받아 둔 동의도 옮길 수 있나요?": "Can I move consent I collected before?",
  "네. 파일에 고객 연락처와 동의한 날을 적어 올리면 그 날짜 그대로 옮깁니다. 전화나 서면으로 받은 동의는 고객 화면에서 직접 입력하고 증빙 메모를 남깁니다.": "Yes. Upload a file with customer contacts and the date each one agreed, and they move over with that date. For consent taken by phone or on paper, add it on the customer screen and leave an evidence note.",
  "우리 서버에서 받은 동의도 기록할 수 있나요?": "Can I record consent collected on our own server?",
  "네. API로 한 번에 100건까지 보냅니다. 회원 ID와 항목, 동의한 시각을 넘기면 그 고객의 이력에 남습니다.": "Yes. Send up to 100 at a time through the API. Pass the member ID, the item, and the time of consent, and it is added to that customer's history.",

  // 마지막 띠
  "다음 가입부터는": "From your next sign-up,",
  "동의를 기록으로 남기세요": "keep a record of consent",
  "약관을 배포하고 가입 화면에 동의 체크를 붙여 보세요.": "Publish your terms and add consent checkboxes to your sign-up screen.",
  "고객이 동의하면 그 고객 기록에 바로 남아요.": "When a customer agrees, it goes straight into their record.",
};

const tr = (s: string) => {
  if (!/[가-힣]/.test(s)) return s;
  const out = EN[s];
  if (out === undefined) throw new Error("term 영어 랜딩: 영어 문구가 없습니다: " + s);
  return out;
};

// 어순이나 마크업이 달라지는 곳은 먼저 통째로 바꾼다. 찾는 글이 없으면 오류를 낸다
const swap = (html: string, from: string | RegExp, to: string) => {
  const out = html.replace(from, to);
  if (out === html) throw new Error("term 영어 랜딩: 바꿀 곳이 없습니다: " + from);
  return out;
};

let html = TERM_LANDING_HTML;
// 설치 문장은 영어에서 "Read" 가 주소 앞에 온다
html = swap(html, '<span class="ln"><span class="k">quiry.me/docs', '<span class="ln">Read <span class="k">quiry.me/docs');
html = swap(html, /<p><a class="sib"[\s\S]*?<\/p>/, '<p>Teams using the <a class="sib" href="https://quiry.me/en">quiry inquiry widget</a> or <a class="sib" href="https://form.quiry.me/en">quiry form</a><br>keep their current workspace and plan.</p>');
// 질문 제목의 "자주 묻는 질문"은 상단 메뉴(FAQ)와 말이 다르다
html = swap(html, "<br>자주 묻는 질문</h2>", "<br>Frequently asked questions</h2>");
// 다른 랜딩으로 가는 단추와 요금 링크는 영어 주소로
html = swap(html, /href="https:\/\/quiry\.me"/g, 'href="https://quiry.me/en"');
html = swap(html, `href="${DEFAULT_BASE_URL}/#pricing"`, `href="${DEFAULT_BASE_URL}/en#pricing"`);

export const TERM_LANDING_HTML_EN = html
  .replace(/>([^<>]+)</g, (_m, s: string) => `>${tr(s)}<`)
  .replace(/\b(aria-label|alt|data-type)="([^"]*)"/g, (_m, name: string, s: string) => `${name}="${tr(s)}"`);
