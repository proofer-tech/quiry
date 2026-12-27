// 요금(#pricing), 자주 묻는 질문(#faq), 마지막 띠(.band) 섹션. 시안 SendLanding.dc.html 마크업을 옮겼다(정적, 신뢰한 문자열).
// page.tsx 가 details 에서 질문과 답을 뽑아 FAQPage JSON-LD 를 만들므로 summary 와 p 는 한 줄에 둔다.
// 결제 플래그가 꺼져 있는 동안 Business 시작하기 버튼은 도입 문의(quiry.me)로 간다
import { SEED } from "@/lib/plan-table";
import { DEFAULT_BASE_URL } from "@/lib/base-url";

// send 개별팩 가격과 크레딧은 plan-table 개별팩 표에서 읽는다(DB 표와 같은 값). 메일 한 통은 10크레딧이다.
const PACK = SEED.appPacks.send;
const PACK_PRICE = PACK.price_won.toLocaleString("ko-KR");
const PACK_CREDITS = `${PACK.monthly_credits / 10000}만`;
const mails = PACK.monthly_credits / 10, PACK_MAILS = `약 ${Math.floor(mails / 10000)}만 ${Math.floor((mails % 10000) / 1000)}천 통`;
// 워드마크: src/components/PackName.tsx 의 send 글자와 같은 마크업이다(정적 HTML 이라 react-dom/server 로 못 그려 문자열로 둔다).
const PACK_NAME = `<span data-pack="send"><svg viewBox="-12 40 574 240" role="img" aria-label="send" stroke="#C2410C" fill="none" stroke-width="31" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;height:.72em;width:auto;vertical-align:-.03em;margin-right:.3em"><path d="M88,160 C80,147 66,142 48,142 C24,142 10,156 10,172 C10,190 26,196 48,201 C72,206 90,214 90,232 C90,250 74,260 50,260 C30,260 14,254 4,240 M124,201 H240 A58,58 0 1 0 224,242 M290,260 V142 M290,196 C290,160 312,142 340,142 C368,142 390,160 390,196 V260 M546,60 V260 M546,201 A58,58 0 1 0 430,201 A58,58 0 1 0 546,201" /></svg>Business</span>`;
const CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>`;
export const PRICE_FAQ_HTML = `
  <section class="sec price" id="pricing" aria-labelledby="price-t">
    <div class="wrap">
      <div class="deco" aria-hidden="true">
        <span class="stk" style="--bg:var(--c-mint);--r:-6deg;left:40px;top:-8px"><img src="/avatars/seal.webp" alt="" width="256" height="256" loading="lazy"></span>
        <span class="stk" style="--bg:var(--c-pink);--r:7deg;right:56px;top:40px"><img src="/avatars/rabbit.webp" alt="" width="256" height="256" loading="lazy"></span>
      </div>
      <div class="head">
        <h2 id="price-t">매달 메일 1만 통 분량을<br>무료로 보내 보세요</h2>
        <p><a class="sib" href="https://quiry.me">quiry 문의</a>, <a class="sib" href="https://form.quiry.me">설문</a>, <a class="sib" href="https://link.quiry.me">링크</a>를 쓰는 팀은 지금 워크스페이스와 요금제 그대로 씁니다.</p>
      </div>
      <div class="plans">
        <div class="plan">
          <span class="stk" style="--bg:var(--c-sky);--r:-6deg;" aria-hidden="true"><img src="/avatars/otter.webp" alt="" width="256" height="256" loading="lazy"></span>
          <span class="nm">Free</span>
          <span class="pr num">0원</span>
          <span class="for">고객에게 처음 메일을 보내 보는 팀</span>
          <ul>
            <li>${CHECK}<span>매달 10만 크레딧<small>메일만 보내면 1만 통</small></span></li>
            <li>${CHECK}우리 도메인 1개, 사이트마다 보내는 사람</li>
            <li>${CHECK}템플릿과 치환자, 열람·클릭·답장 기록</li>
            <li>${CHECK}광고 표기, 수신 거부, 동의 확인</li>
            <li>${CHECK}<span>메일 아래 quiry 표시<small>"quiry 발송으로 보냈어요" 한 줄</small></span></li>
          </ul>
          <a class="btn" href="/login?next=%2Fconsole">Free로 시작하기</a>
        </div>
        <div class="plan pro">
          <span class="nm">${PACK_NAME}</span>
          <span class="pr num">${PACK_PRICE}원<small>/월, VAT 별도</small></span>
          <span class="for">소식과 광고를 자주 보내는 팀</span>
          <ul>
            <li class="base">${CHECK}Free의 모든 기능</li>
            <li>${CHECK}<span>매달 ${PACK_CREDITS} 크레딧, 모자라면 충전<small>메일만 보내면 ${PACK_MAILS}</small></span></li>
            <li>${CHECK}고객 연락처 10만 명</li>
            <li>${CHECK}메일 아래 quiry 표시 끄기</li>
            <li>${CHECK}<span>문자 발송(준비 중)<small>SMS, LMS, 알림톡</small></span></li>
          </ul>
          <a class="btn" href="https://quiry.me">Business 시작하기</a>
          <a class="alt" href="${DEFAULT_BASE_URL}/#pricing">다른 앱도 쓴다면 Business+</a>
        </div>
        <div class="plan ptn">
          <span class="nm">Partner</span>
          <span class="pr">별도 과금</span>
          <span class="for">계약과 전담 지원이 필요한 기업</span>
          <ul>
            <li class="base">${CHECK}Business+의 모든 기능</li>
            <li>${CHECK}크레딧과 워크스페이스는 계약한 만큼</li>
            <li>${CHECK}보내는 양과 도메인 수를 규모에 맞춰</li>
            <li>${CHECK}여러 사이트를 묶은 보내는 사람</li>
            <li>${CHECK}주문서 계약, 청구와 정산 협의</li>
          </ul>
          <a class="btn" href="https://quiry.me">도입 문의</a>
        </div>
      </div>
      <div class="crs">
        <h3 id="crs-t">크레딧</h3>
        <p>남은 크레딧이 모자라면 발송은 시작하기 전에 멈춰요. Business는 충전하면 바로 보낼 수 있고, 다음 달 1일에 크레딧이 다시 채워져요. API와 MCP는 크레딧이 빠지지 않아요.</p>
      </div>
    </div>
  </section>

  <section class="sec faq" id="faq" aria-labelledby="faq-t">
    <div class="wrap grid">
      <h2 id="faq-t">도입 전에<br>자주 묻는 질문</h2>
      <div>
        <details open=""><summary>뉴스레터 도구와 뭐가 다른가요?</summary><p>편집기와 발송 결과는 비슷하게 갖췄습니다. quiry 발송은 문의, 설문, 링크로 만난 고객 기록에서 바로 받는 사람을 고르기 때문에 명단을 옮겨 담지 않습니다. 고객이 답장하면 받은 문의에 대화가 열리고, 받은 메일과 클릭은 고객 활동에 남습니다.</p></details>
        <details><summary>광고 메일과 일반 메일은 어떻게 다른가요?</summary><p>메일마다 둘 중 하나를 고릅니다. 광고는 수신에 동의한 사람에게만 가고, 제목 앞 (광고)와 아래 보내는 쪽 정보, 수신 거부 링크가 붙습니다. 일반은 서비스 공지나 신청 확인처럼 광고가 아닌 안내라 동의 없이 보내지만, 본문에 홍보가 섞이면 보내기 전에 알려 드립니다.</p></details>
        <details><summary>수신 동의는 어디서 받나요?</summary><p>quiry 약관과 동의에서 동의 문구를 버전으로 관리하고, quiry 설문과 문의 위젯, 사이트 동의 체크로 받습니다. 고객마다 언제 어느 버전에 동의했는지 남습니다. 광고를 보내려면 약관과 동의를 함께 켭니다.</p></details>
        <details><summary>밤에도 광고를 보낼 수 있나요?</summary><p>밤 9시부터 아침 8시 사이에는 야간 광고에도 따로 동의한 사람에게만 갑니다. 예약 시각이 이 시간대라면 아침으로 미루거나 야간 동의가 없는 사람을 빼고 보낼 수 있습니다. 메일의 야간 제한은 법이 아니라 quiry 정책입니다.</p></details>
        <details><summary>우리 도메인이 꼭 있어야 하나요?</summary><p>네. 고객에게 가는 메일은 인증한 우리 도메인 주소로만 나갑니다. 인증 전에도 작성 중인 메일을 워크스페이스 멤버에게 시험 발송할 수 있고, 크레딧은 빠지지 않습니다.</p></details>
        <details><summary>크레딧을 다 쓰면 어떻게 되나요?</summary><p>80%를 쓰면 미리 알려 드립니다. 남은 크레딧보다 많이 보내는 발송은 시작하기 전에 멈춥니다. Business에서는 충전하면 바로 보낼 수 있고, Free는 다음 달 1일에 크레딧이 다시 채워집니다.</p></details>
        <details><summary>문자도 보낼 수 있나요?</summary><p>아직 보낼 수 없습니다. 문자(SMS, LMS, 알림톡) 발송은 준비 중이고, 지금은 메일만 보냅니다.</p></details>
      </div>
    </div>
  </section>

  <section class="band" aria-labelledby="band-t">
    <div class="row" aria-hidden="true">
      <span class="stk" style="--bg:var(--c-sky);--r:-6deg;"><img src="/avatars/otter.webp" alt="" width="256" height="256" loading="lazy"></span>
      <span class="stk" style="--bg:var(--c-orange);--r:5deg;"><img src="/avatars/fox.webp" alt="" width="256" height="256" loading="lazy"></span>
      <span class="stk" style="--bg:var(--c-pink);--r:-4deg;"><img src="/avatars/rabbit.webp" alt="" width="256" height="256" loading="lazy"></span>
      <span class="stk" style="--bg:var(--c-yellow);--r:7deg;"><img src="/avatars/panda.webp" alt="" width="256" height="256" loading="lazy"></span>
      <span class="stk" style="--bg:var(--c-mint);--r:-5deg;"><img src="/avatars/seal.webp" alt="" width="256" height="256" loading="lazy"></span>
    </div>
    <h2 id="band-t">다음 소식은<br>고객 기록에서 보내 보세요</h2>
    <p>도메인을 인증하고 멤버에게 시험 메일부터 보내 보세요. 고객이 답장하면 받은 문의에서 이어집니다.</p>
    <div class="cta">
      <a class="btn" href="/login?next=%2Fconsole">무료로 시작하기</a>
      <a class="btn line" href="https://quiry.me">도입 문의</a>
    </div>
  </section>

`;
