// term 랜딩 요금(#pricing), 자주 묻는 질문(#faq), 마지막 띠. 시안 TermLanding.dc.html 마크업이다(정적, 신뢰한 문자열).
// page.tsx 가 details 에서 질문과 답을 뽑아 FAQPage JSON-LD 를 만들므로 summary 와 p 는 한 줄에 둔다.
import { SEED, planLimit } from "@/lib/plan-table";
import { DEFAULT_BASE_URL } from "@/lib/base-url";

// 가격, 크레딧, 연락처 한도는 plan-table 에서 읽는다(DB 표와 같은 값)
const man = (n: number) => `${n / 10000}만`;
const PACK = SEED.appPacks.term;
const PRICE = PACK.price_won.toLocaleString("ko-KR");
const CREDITS = man(PACK.monthly_credits);
const FREE = man(SEED.plans.free.monthly_credits!);
const CONTACTS = man(planLimit({ plan: "free", app_packs: ["term"] }, "contact_limit")!);
// page.tsx 의 SoftwareApplication offers 가 화면 요금과 같은 값을 쓴다
export const TERM_PRICE_WON = PACK.price_won;

export const PRICE_FAQ_HTML = `
  <section class="sec price" id="pricing" aria-labelledby="price-t">
    <div class="wrap">
      <div class="deco">
        <span class="stk" style="--bg:var(--c-mint);--r:-6deg;left:40px;top:-8px" aria-hidden="true"><img src="/avatars/deer.webp" alt="" width="256" height="256"></span>
        <span class="stk" style="--bg:var(--c-pink);--r:7deg;right:56px;top:40px" aria-hidden="true"><img src="/avatars/rabbit.webp" alt="" width="256" height="256"></span>
      </div>
      <div class="head">
        <h2 id="price-t">약관과 동의 기록은<br>무료로 시작하세요</h2>
        <p><a class="sib" href="https://quiry.me">quiry 문의 위젯</a>이나 <a class="sib" href="https://form.quiry.me">quiry 설문</a>을 쓰는 팀은<br>지금 워크스페이스와 요금제 그대로 씁니다.</p>
      </div>
      <div class="plans">
        <div class="plan">
          <span class="stk" style="--bg:var(--c-sky);--r:-6deg;" aria-hidden="true"><img src="/avatars/otter.webp" alt="" width="256" height="256"></span>
          <span class="nm">Free</span>
          <span class="pr num">0원</span>
          <span class="for">처음 약관과 동의를 붙이는 팀</span>
          <ul>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>매달 ${FREE} 크레딧<small>동의만 기록하면 ${FREE} 건</small></span></li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>약관 작성, 버전 관리, 공개 주소</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>기본 템플릿 4개<small>개인정보 수집·이용, 광고 메일, 광고 문자, 야간 광고</small></span></li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>동의 체크와 약관 모달, 레이어, 끼워 넣기</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>고객마다 동의 이력과 CSV 내려받기</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>약관 아래 quiry 표시</li>
          </ul>
          <a class="btn" href="/login?next=%2Fconsole">Free로 시작하기</a>
        </div>
        <div class="plan pro">
          <span class="nm"><svg class="svc-wm" viewBox="-12 40 488 240" role="img" aria-label="term"><g fill="none" stroke="#C5DF93" stroke-width="31" stroke-linecap="round" stroke-linejoin="round"><path transform="translate(-400 0)" d="M432,98 V228 C432,252 448,262 474,256 M404,146 H466"></path><path transform="translate(-14 0)" d="M124,201 H240 A58,58 0 1 0 224,242"></path><path transform="translate(22 0)" d="M240,260 V190 C240,158 262,142 292,146 M318,260 V176 A30,30 0 0 1 378,176 V260 M378,176 A30,30 0 0 1 438,176 V260"></path></g></svg>Business</span>
          <span class="pr num">${PRICE}원<small>/월, VAT 별도</small></span>
          <span class="for">동의를 받고 기록을 관리하는 팀</span>
          <ul>
            <li class="base"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Free의 모든 기능</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>매달 ${CREDITS} 크레딧, 모자라면 충전<small>동의만 기록하면 ${CREDITS} 건</small></span></li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>고객 연락처 ${CONTACTS} 명</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>약관 아래 quiry 표시 끄기</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>처리 결과 통지와 2년 재확인 자동 발송<small>quiry 발송을 함께 켜야 나갑니다</small></span></li>
          </ul>
          <a class="btn" href="https://quiry.me">Business 시작하기</a>
          <a class="alt" href="${DEFAULT_BASE_URL}/#pricing">다른 앱도 쓴다면 Business+</a>
        </div>
        <div class="plan ptn">
          <span class="nm">Partner</span>
          <span class="pr">별도 과금</span>
          <span class="for">계약과 전담 지원이 필요한 기업</span>
          <ul>
            <li class="base"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Business+의 모든 기능</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>크레딧과 워크스페이스는 계약한 만큼</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>고객 연락처 한도 협의</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>주문서 계약, 청구와 정산 협의</li>
          </ul>
          <a class="btn" href="https://quiry.me">도입 문의</a>
        </div>
      </div>
      <div class="crs">
        <h3 id="crs-t">크레딧</h3>
        <p>동의 기록 1건에 1크레딧이 빠져요. API와 MCP 호출에는 크레딧이 빠지지 않아요. 크레딧을 다 써도 동의와 철회는 그대로 저장돼요. 저장한 기록은 충전하거나 다음 달 1일이 되면 먼저 온 순서로 볼 수 있어요.</p>
      </div>
    </div>
  </section>

  <section class="sec faq" id="faq" aria-labelledby="faq-t">
    <div class="wrap grid">
      <h2 id="faq-t">도입 전에<br>자주 묻는 질문</h2>
      <div>
        <details open=""><summary>바이브코딩으로 만든 사이트의 약관은 어떻게 만드나요?</summary><p>quiry 약관과 동의에서 템플릿 초안을 고치거나 직접 써서 배포합니다. 그다음 코딩 AI에게 설치 문장을 보내면 가입 화면에 동의 체크가, 사이트 아래쪽에 약관 링크가 붙습니다. Cursor, Claude Code, Lovable, v0로 만든 사이트에 같은 방법으로 붙입니다.</p></details>
        <details><summary>바이브코딩으로 만든 작은 사이트에도 약관이 필요한가요?</summary><p>회원가입이나 문의로 이름과 이메일을 받는다면 개인정보를 어떻게 쓰는지 알려야 합니다. 광고 메일이나 문자를 보내려면 수신 동의도 따로 받아야 합니다. 두 가지 동의 문구는 기본 템플릿에 들어 있습니다.</p></details>
        <details><summary>이용약관도 템플릿이 있나요?</summary><p>기본 템플릿은 개인정보 수집·이용, 광고 메일 수신, 광고 문자 수신, 야간 광고 수신입니다. 이용약관은 직접 만들기로 씁니다. 쓰던 AI에 quiry를 연결하면 AI가 쓴 초안을 바로 저장할 수 있습니다. 템플릿과 초안은 사업에 맞게 고친 뒤 배포해 주세요.</p></details>
        <details><summary>약관을 바꾸면 먼저 동의한 고객은 어떻게 되나요?</summary><p>그 고객의 기록에는 동의할 때 본 버전이 그대로 남습니다. 지난 버전도 같은 주소에서 계속 볼 수 있습니다. 고객 목록에서 지난 버전에 동의한 사람만 골라 새로 동의를 받을 수도 있습니다.</p></details>
        <details><summary>전에 받아 둔 동의도 옮길 수 있나요?</summary><p>네. 파일에 고객 연락처와 동의한 날을 적어 올리면 그 날짜 그대로 옮깁니다. 전화나 서면으로 받은 동의는 고객 화면에서 직접 입력하고 증빙 메모를 남깁니다.</p></details>
        <details><summary>우리 서버에서 받은 동의도 기록할 수 있나요?</summary><p>네. API로 한 번에 100건까지 보냅니다. 회원 ID와 항목, 동의한 시각을 넘기면 그 고객의 이력에 남습니다.</p></details>
      </div>
    </div>
  </section>

  <section class="band" aria-labelledby="band-t">
    <div class="row" aria-hidden="true">
      <span class="stk" style="--bg:var(--c-sky);--r:-6deg"><img src="/avatars/otter.webp" alt="" width="256" height="256"></span>
      <span class="stk" style="--bg:var(--c-orange);--r:5deg"><img src="/avatars/fox.webp" alt="" width="256" height="256"></span>
      <span class="stk" style="--bg:var(--c-pink);--r:-4deg"><img src="/avatars/rabbit.webp" alt="" width="256" height="256"></span>
      <span class="stk" style="--bg:var(--c-yellow);--r:7deg"><img src="/avatars/panda.webp" alt="" width="256" height="256"></span>
      <span class="stk" style="--bg:var(--c-mint);--r:-5deg"><img src="/avatars/seal.webp" alt="" width="256" height="256"></span>
    </div>
    <h2 id="band-t">다음 가입부터는<br>동의를 기록으로 남기세요</h2>
    <p>약관을 배포하고 가입 화면에 동의 체크를 붙여 보세요.<br>고객이 동의하면 그 고객 기록에 바로 남아요.</p>
    <div class="cta">
      <a class="btn" href="/login?next=%2Fconsole">무료로 시작하기</a>
      <a class="btn line" href="https://quiry.me">도입 문의</a>
    </div>
  </section>
`;
