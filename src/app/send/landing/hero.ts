// 히어로 섹션(시안 section.hero)
// 시안 design/snapshot/boards/SendLanding.dc.html 의 해당 구역 마크업을 옮긴다(정적, 신뢰한 문자열). 시안의 /_blob 그림은 /avatars 로 대응했다.
// 제목 둘째 줄 .hl 의 b 는 밑줄 끝 매듭이고, 실이 시작하는 위치 마커다.
export const HERO_HTML = `
  <section class="hero" aria-labelledby="hero-t">
    <div class="deco" aria-hidden="true">
      <span class="stk" style="--bg:var(--c-mint);--r:-6deg;left:132px;top:104px;width:112px"><img src="/avatars/seal.webp" alt="" width="256" height="256"></span>
      <div class="pair me" style="left:56px;top:372px"><p class="bub me"><span class="who">김서연 · 오전 8:12</span>후기 메일 잘 받았어요. 2부 자료도 받을 수 있을까요?</p><span class="stk" style="--bg:var(--c-orange);--r:6deg;"><img src="/avatars/fox.webp" alt="" width="256" height="256"></span></div>
      <span class="stk" style="--bg:var(--c-yellow);--r:6deg;right:150px;top:96px;width:96px"><img src="/avatars/panda.webp" alt="" width="256" height="256"></span>
      <div class="pair team" style="right:56px;top:372px"><span class="stk" style="--bg:var(--c-sky);--r:-4deg;"><img src="/avatars/otter.webp" alt="" width="256" height="256"></span><p class="bub team"><span class="who">이지원 · 오전 9:03</span>답장 주신 대화에 바로 올려 드릴게요.</p></div>
    </div>
    <div class="wrap txt">
      <h1 id="hero-t"><span class="ln"><span class="li">아직도 고객명단을</span></span><span class="ln"><span class="li hl"><span>따로 받아서 넣고 계신가요?</span><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M1 6 C 30 2, 70 9, 99 4"></path></svg><b aria-hidden="true"></b></span></span></h1>
      <p class="lead">quiry 고객에 모인 연락처로 바로 메일을 보내세요.<br>광고 표기와 수신 거부, 동의 확인은 보낼 때마다 quiry가 챙겨요.</p>
      <div class="cta">
        <div class="btns"><a class="btn" href="/login?next=%2Fconsole">무료로 시작하기</a><a class="btn line" href="#how">받는 사람이 보는 메일</a></div>
        <p class="sub"><span>우리 도메인을 인증하면 바로 보내요. 매달 메일 1만 통 분량이 무료예요.</span></p>
      </div>
    </div>
    <div class="wrap">
      <figure class="tile" style="height:600px" aria-label="태그로 고른 212명 중 광고 동의가 없거나 수신을 거부한 사람이 빠져 148명에게 광고 메일을 예약하고, 보낸 뒤 열람과 클릭, 받은 문의로 들어온 답장을 보는 모습">
        <div class="sm-card sm-comp" style="left:80px;top:72px;width:470px">
          <div class="sm-h"><b>새 메일</b><span class="sm-tg">프루퍼</span><span class="sm-sp"></span><span class="sm-kind"><span>일반</span><span class="on">광고</span></span></div>
          <div class="sm-b">
            <p class="sm-subj"><i>(광고)</i> 12월 with CTO 얼리버드, 이번 주 금요일까지</p>
            <div class="sm-math">
              <div class="sm-row top"><span>받는 사람 · 태그 with CTO 참석자</span><b class="n" data-n="212">212명</b></div>
              <div class="sm-row out"><span>광고 동의 없음</span><b>−51</b></div>
              <div class="sm-row out"><span>재확인 필요</span><b>−4</b></div>
              <div class="sm-row out"><span>수신 거부</span><b>−6</b></div>
              <div class="sm-row out"><span>반송된 주소</span><b>−3</b></div>
              <div class="sm-row sum"><span>실제로 보낼 인원</span><b class="n sumn" data-to="148">148명</b></div>
            </div>
            <span class="sm-btn">12월 15일 08:00에 보내기</span>
          </div>
        </div>
        <svg class="dm-line" style="position:absolute;left:556px;top:300px;width:124px;height:80px;overflow:visible" viewBox="0 0 140 80" aria-hidden="true"><path d="M0 60 C50 70 80 10 136 16" fill="none" stroke="#C2410C" stroke-width="3" stroke-linecap="round"></path><circle cx="136" cy="16" r="6" fill="#C2410C"></circle></svg>
        <div class="sm-card sm-rep" style="left:686px;top:116px;width:440px">
          <div class="sm-h"><b>보낸 메일</b><span>12월 15일 08:00 · 148명에게</span></div>
          <div class="sm-b">
            <div class="sm-stats"><div><span>열람</span><b>61%</b></div><div><span>클릭</span><b>18%</b></div><div><span>답장</span><b>3</b></div></div>
            <p class="sm-cap">답장은 받은 문의 대화가 돼요</p>
            <ul class="sm-list">
              <li class="sm-li"><img class="av" src="/avatars/fox.webp" alt=""><span><b>김서연</b>2부 자료도 받을 수 있을까요?</span><em>대화 열기</em></li>
              <li class="sm-li"><img class="av" src="/avatars/deer.webp" alt=""><span><b>이도윤</b>다음 회차에 저희 팀 사례도 발표하고 싶어요</span><em>대화 열기</em></li>
              <li class="sm-li"><img class="av" src="/avatars/penguin.webp" alt=""><span><b>박하늘</b>회사 메일로 받고 싶은데 바꿀 수 있나요?</span><em>대화 열기</em></li>
            </ul>
          </div>
        </div>
        <button type="button" class="replay"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path><path d="M3 3v5h5"></path></svg>다시 보기</button>
      </figure>
    </div>
  </section>
`;
