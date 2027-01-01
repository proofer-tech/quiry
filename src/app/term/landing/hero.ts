// term 랜딩 히어로. 시안 TermLanding.dc.html 마크업이다(정적, 신뢰한 문자열).
export const HERO_HTML = `
  <section class="hero" aria-labelledby="hero-t">
    <div class="deco">
      <span class="stk" style="--bg:var(--c-mint);--r:-6deg;left:132px;top:104px;width:112px" aria-hidden="true"><img src="/avatars/deer.webp" alt="" width="256" height="256"></span>
      <div class="pair me" style="left:56px;top:372px"><p class="bub me"><span class="who">김서연 · 오후 1:52</span>이용약관에 동의하고 가입했어요</p><span class="stk" style="--bg:var(--c-orange);--r:6deg;" aria-hidden="true"><img src="/avatars/fox.webp" alt="" width="256" height="256"></span></div>
      <span class="stk" style="--bg:var(--c-blue);--r:6deg;right:150px;top:96px;width:96px" aria-hidden="true"><img src="/avatars/penguin.webp" alt="" width="256" height="256"></span>
      <div class="pair team" style="right:56px;top:372px"><span class="stk" style="--bg:var(--c-sky);--r:-4deg;" aria-hidden="true"><img src="/avatars/otter.webp" alt="" width="256" height="256"></span><p class="bub team"><span class="who">이지원 · 오후 2:14</span>12월 14일 약관으로 받은 동의네요.</p></div>
    </div>
    <div class="wrap txt">
      <h1 id="hero-t"><span class="ln"><span class="li">약관은 올렸는데</span></span><span class="ln"><span class="li hl">동의 기록은 남아 있나요?<svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 C18 2 34 9 52 5 S84 2 100 5"></path></svg><b aria-hidden="true"></b></span></span></h1>
      <p class="lead">약관 페이지와 동의 체크를 사이트에 붙이세요.<br>누가 언제 어느 버전에 동의했는지 고객마다 남아요.</p>
      <div class="cta">
        <a class="btn" href="/login?next=%2Fconsole">무료로 시작하기</a>
        <a class="btn line" href="https://term.quiry.me/proofer/terms">예시 약관 열어 보기</a>
      </div>
    </div>
    <div class="wrap">
      <figure class="tile" aria-label="회원가입 화면에서 체크한 동의가 quiry 고객 기록에 약관 버전과 함께 남은 모습">
        <div class="fcard" style="left:96px;top:112px;width:420px">
          <h4>회원가입</h4>
          <p class="d">hanbit.kr</p>
          <label class="fq"><span>이름</span><span class="fin" data-type="김서연">김서연</span></label>
          <label class="fq"><span>이메일</span><span class="fin" data-type="seoyeon@hanbit.kr">seoyeon@hanbit.kr</span></label>
          <div class="cks"><span class="ck "><i></i>이용약관<u>전문 보기</u></span><span class="ck "><i></i>개인정보 수집·이용 동의<u>전문 보기</u></span><span class="ck dm-pick on"><i></i>마케팅·광고 정보 수신(메일)<u>전문 보기</u></span></div>
          <span class="fsend dm-send" style="margin-bottom:10px">가입하기</span>
        </div>
        <svg class="dm-line" style="position:absolute;left:520px;top:334px;width:140px;height:80px;overflow:visible" viewBox="0 0 140 80" aria-hidden="true"><path d="M0 60 C50 70 80 10 136 16" fill="none" stroke="#4D7C0F" stroke-width="4" stroke-linecap="round"></path><circle cx="136" cy="16" r="7" fill="#4D7C0F"></circle></svg>
        <div class="ibox dm-box" style="left:668px;top:126px;width:500px">
          <div class="ih"><h5>김서연</h5><span class="chip">seoyeon@hanbit.kr</span><span class="svc">수신 동의</span></div>
          <div class="ib">
            <div class="ans"><table class="ctb"><thead><tr><th>항목</th><th>상태</th><th>동의한 버전</th></tr></thead><tbody>
              <tr><td>이용약관</td><td><span class="ok">동의함</span></td><td>20261214-1</td></tr>
              <tr><td>개인정보 수집·이용 동의</td><td><span class="ok">동의함</span></td><td>20261120-1</td></tr>
              <tr><td>마케팅·광고 정보 수신(메일)</td><td><span class="ok">동의함</span></td><td>20261210-1</td></tr>
            </tbody></table></div>
            <h6 class="from">이력</h6>
            <div class="rep"><div class="hist"><div>동의 · 이용약관</div><span>2026. 12. 20 13:52 · 문구 20261214-1 · 위젯 · hanbit.kr/signup</span></div></div>
            <div class="rep"><div class="hist"><div>동의 · 마케팅·광고 정보 수신(메일)</div><span>2026. 12. 20 13:52 · 문구 20261210-1 · 위젯 · hanbit.kr/signup</span></div></div>
          </div>
        </div>
        <button type="button" class="replay"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path><path d="M3 3v5h5"></path></svg>다시 보기</button>
      </figure>
    </div>
  </section>
`;
