// 이야기 섹션(시안 #how: 고객 기록 -> 메일 -> 고객 기록)과 큰 글자 띠(#open). 시안 design/snapshot/boards/SendLanding.dc.html 의 마크업을 옮겼다(정적, 신뢰한 문자열).
export const HOW_HTML = `
  <section class="sec" id="how" aria-labelledby="how-t">
    <div class="wrap">
      <div class="head"><h2 id="how-t">고객 기록에서 보내고<br>고객 기록으로 돌아와요</h2><p>문의, 설문, 링크로 쌓인 기록으로 받을 사람을 고르고, 보낸 메일의 열람과 클릭, 답장은 다시 그 고객의 기록에 남아요.</p></div>
      <div class="scenes loop">
        <div class="lc">
          <span class="when"><b>1</b>고를 때</span>
          <div class="lpic" style="--bg:var(--c-yellow)">
            <div class="lcard">
              <div class="lwho"><img src="/avatars/fox.webp" alt=""><b>김서연</b><span>seoyeon@withcto.kr</span></div>
              <div class="ltags"><span>with CTO 참석자</span><span>2026 · 10회차</span></div>
              <ul class="lrows">
                <li class="sm-li"><i>문의</i><span>11회차 일정이 궁금해요</span></li>
                <li class="sm-li"><i>설문</i><span>11회차 미리 신청</span></li>
                <li class="sm-li"><i>링크</i><span>명함 QR로 들어옴</span></li>
                <li class="sm-li ok"><i>동의</i><span>마케팅 메일 · 20261214-1</span><em><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg></em></li>
              </ul>
            </div>
          </div>
          <h3>받을 사람은<br>이 기록으로 골라요</h3>
          <p>태그, 설문 응답, 들어온 링크로 조건을 걸어요. 동의가 없거나 수신을 거부한 사람은 보내기 전에 빠져요.</p>
        </div>
        <div class="lc">
          <span class="when"><b>2</b>쓸 때</span>
          <div class="lpic" style="--bg:var(--c-pink)">
            <div class="lcard lmail">
              <span class="fr">with CTO · news@proofer.tech</span>
              <b class="sj"><i>(광고)</i> 11회차 얼리버드, 이번 주 금요일까지</b>
              <p class="sm-li"><span class="v">서연</span> 님, <span class="v">11회차</span> 미리 신청해 주셔서 자리를 먼저 열었어요.</p>
              <p class="sm-li">금요일까지 신청하면 얼리버드 가격이 적용돼요.</p>
              <span class="cta sm-li">얼리버드 신청하기</span>
              <small>수신을 원하지 않으시면 <u>수신 거부</u>를 눌러 주십시오.</small>
            </div>
          </div>
          <h3>고객마다<br>다른 메일이 가요</h3>
          <p>이름, 회사, 신청 회차 같은 값이 받는 사람마다 바뀌어요. 자주 쓰는 메일은 템플릿으로 저장해요.</p>
        </div>
        <div class="lc">
          <span class="when"><b>3</b>보낸 뒤</span>
          <div class="lpic" style="--bg:var(--c-mint)">
            <div class="lcard">
              <div class="lwho"><img src="/avatars/fox.webp" alt=""><b>김서연</b><span>고객 활동</span></div>
              <ol class="ltime">
                <li class="sm-li"><span class="t">08:00</span><span>메일 받음 · 11회차 얼리버드</span></li>
                <li class="sm-li"><span class="t">08:12</span><span>열어 봄</span></li>
                <li class="sm-li"><span class="t">08:13</span><span>클릭 · 얼리버드 신청하기</span></li>
                <li class="sm-li rep"><span class="t">08:20</span><span>답장 · 받은 문의로</span></li>
              </ol>
            </div>
          </div>
          <h3>반응은<br>같은 기록에 쌓여요</h3>
          <p>열람과 클릭은 고객 활동에 남고, 답장은 받은 문의에서 그 고객과 나누던 대화로 이어져요.</p>
        </div>
      </div>
    </div>
  </section>

  <section class="moments" id="open" aria-label="다른 메일 도구를 쓰던 때는">
    <span class="stk" style="--bg:var(--c-yellow);--r:-10deg;right:56px;top:20px;width:104px" aria-hidden="true"><img src="/avatars/panda.webp" alt=""></span>
    <span class="stk" style="--bg:var(--c-lime);--r:8deg;right:196px;bottom:72px;width:96px" aria-hidden="true"><img src="/avatars/deer.webp" alt=""></span>
    <div class="wrap">
      <span class="kick">다른 메일 도구를 쓰던 때는</span>
      <ul>
        <li><span class="big">내려받아 다시 올리던 명단</span><span class="note">문의한 고객을 CSV로 내려받아 메일 도구에 올렸습니다.</span></li>
        <li><span class="big">손으로 붙이던 (광고)</span><span class="note">제목 앞 표기와 아래 회사 정보를 메일마다 확인했습니다.</span></li>
        <li><span class="big">찾을 수 없던 동의 날짜</span><span class="note">언제 무엇에 동의했는지 물어보면 보여 줄 기록이 없었습니다.</span></li>
        <li><span class="big">개인 메일함에 쌓이던 답장</span><span class="note">고객이 답장해도 고객 기록에는 남지 않았습니다.</span></li>
      </ul>
      <p class="end">메일도 고객 기록에서 보내세요</p>
    </div>
  </section>
`;
