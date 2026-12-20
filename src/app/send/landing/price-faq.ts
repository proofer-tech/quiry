// 요금(#pricing), 자주 묻는 질문(#faq), 마지막 띠(.band) 섹션. 시안 SendLanding.dc.html 마크업을 옮겼다(정적, 신뢰한 문자열).
// page.tsx 가 details 에서 질문과 답을 뽑아 FAQPage JSON-LD 를 만들므로 summary 와 p 는 한 줄에 둔다.
export const PRICE_FAQ_HTML = `
  <section class="sec price" id="pricing" aria-labelledby="price-t">
    <div class="wrap">
      <div class="deco" aria-hidden="true">
        <span class="stk" style="--bg:var(--c-mint);--r:-6deg;left:40px;top:-8px"><img src="/avatars/seal.webp" alt="" width="256" height="256" loading="lazy"></span>
        <span class="stk" style="--bg:var(--c-pink);--r:7deg;right:56px;top:40px"><img src="/avatars/rabbit.webp" alt="" width="256" height="256" loading="lazy"></span>
      </div>
      <div class="head">
        <h2 id="price-t">한 달 100통까지<br>무료로 보내 보세요</h2>
        <p><a class="sib" href="https://quiry.me">quiry 문의</a>, <a class="sib" href="https://form.quiry.me">폼</a>, <a class="sib" href="https://link.quiry.me">링크</a>를 쓰는 팀은 지금 워크스페이스와 요금제 그대로 씁니다.</p>
      </div>
      <div class="plans">
        <div class="plan">
          <span class="stk" style="--bg:var(--c-sky);--r:-6deg;" aria-hidden="true"><img src="/avatars/otter.webp" alt="" width="256" height="256" loading="lazy"></span>
          <span class="nm">Free</span>
          <span class="pr">0원</span>
          <span class="for">고객에게 처음 메일을 보내 보는 팀</span>
          <ul>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>한 달 메일 100통</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>우리 도메인 1개, 사이트마다 보내는 사람</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>템플릿과 치환자, 열람·클릭·답장 기록</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>광고 표기, 수신 거부, 동의 확인</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>메일 아래 quiry 표시<small>"quiry 발송으로 보냈어요" 한 줄</small></span></li>
          </ul>
          <a class="btn" href="/login?next=%2Fconsole">Free로 시작하기</a>
        </div>
        <div class="plan pro">
          <span class="nm">Partner</span>
          <span class="pr">협의 후 결정</span>
          <span class="for">소식과 광고를 자주 보내는 팀</span>
          <ul>
            <li class="base"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Free의 모든 기능</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>보내는 양과 도메인 수를 규모에 맞춰</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>여러 사이트를 묶은 보내는 사람</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>메일 아래 quiry 표시 끄기</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>동의 처리 결과 통지와 재확인 자동 발송</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>문자 발송<small>준비 중이에요</small></span></li>
          </ul>
          <a class="btn" href="https://quiry.me">도입 문의</a>
        </div>
      </div>
    </div>
  </section>

  <section class="sec faq" id="faq" aria-labelledby="faq-t">
    <div class="wrap grid">
      <h2 id="faq-t">도입 전에<br>자주 묻는 질문</h2>
      <div>
        <details open=""><summary>뉴스레터 도구와 뭐가 다른가요?</summary><p>편집기와 발송 결과는 비슷하게 갖췄습니다. quiry 발송은 문의, 설문, 링크로 만난 고객 기록에서 바로 받는 사람을 고르기 때문에 명단을 옮겨 담지 않습니다. 고객이 답장하면 받은 문의에 대화가 열리고, 받은 메일과 클릭은 고객 활동에 남습니다.</p></details>
        <details><summary>광고 메일과 일반 메일은 어떻게 다른가요?</summary><p>메일마다 둘 중 하나를 고릅니다. 광고는 수신에 동의한 사람에게만 가고, 제목 앞 (광고)와 아래 보내는 쪽 정보, 수신 거부 링크가 붙습니다. 일반은 서비스 공지나 신청 확인처럼 광고가 아닌 안내라 동의 없이 보내지만, 본문에 홍보가 섞이면 보내기 전에 알려 드립니다.</p></details>
        <details><summary>수신 동의는 어디서 받나요?</summary><p>quiry 약관과 동의에서 동의 문구를 버전으로 관리하고, quiry 폼과 문의 위젯, 사이트 동의 체크로 받습니다. 고객마다 언제 어느 버전에 동의했는지 남습니다. 광고를 보내려면 약관과 동의를 함께 켭니다.</p></details>
        <details><summary>밤에도 광고를 보낼 수 있나요?</summary><p>밤 9시부터 아침 8시 사이에는 야간 광고에도 따로 동의한 사람에게만 갑니다. 예약 시각이 이 시간대라면 아침으로 미루거나 야간 동의가 없는 사람을 빼고 보낼 수 있습니다.</p></details>
        <details><summary>우리 도메인이 꼭 있어야 하나요?</summary><p>네. 고객에게 가는 메일은 인증한 우리 도메인 주소로만 나갑니다. 인증 전에도 쓰고 있는 메일을 나에게 보내 보는 시험 발송은 할 수 있습니다.</p></details>
        <details><summary>한 달 100통을 넘기면 어떻게 되나요?</summary><p>80%를 쓰면 미리 알려 드리고, 넘는 발송은 다음 달 1일로 미뤄집니다. Partner로 바꾸면 미뤄 둔 발송도 바로 나갑니다.</p></details>
        <details><summary>문자도 보낼 수 있나요?</summary><p>문자는 Partner 기능으로 준비하고 있습니다. 지금은 메일만 보냅니다.</p></details>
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
    <p>도메인을 인증하고 나에게 시험 메일부터 보내 보세요. 고객이 답장하면 받은 문의에서 이어집니다.</p>
    <div class="cta">
      <a class="btn" href="/login?next=%2Fconsole">무료로 시작하기</a>
      <a class="btn line" href="https://quiry.me">도입 문의</a>
    </div>
  </section>

`;
