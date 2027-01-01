// term 랜딩 코딩 AI로 붙이기(#ai). 시안 TermLanding.dc.html 마크업이다(정적, 신뢰한 문자열).
export const AI_HTML = `
  <section class="sec fill" id="ai" aria-labelledby="fill-t">
    <div class="wrap grid">
      <div class="txt">
        <span class="kick">코딩 AI로 붙이기</span>
        <h2 id="fill-t">바이브코딩 사이트에<br>약관과 동의 붙이기</h2>
        <p>Cursor, Claude Code, Lovable로 만든 사이트라면 아래 문장을 코딩 AI에 보내세요. 가입 화면에 동의 체크를 두고 사이트 아래쪽에 약관 링크를 달아 줍니다.</p>
        <noscript><style>.tl .code[hidden]{display:block}</style></noscript>
        <div class="ctabs" role="tablist" aria-label="넣는 방법">
          <button type="button" role="tab" id="ft-ai" aria-selected="true" aria-controls="fp-ai">AI에게 부탁</button>
          <button type="button" role="tab" id="ft-code" aria-selected="false" aria-controls="fp-code" tabindex="-1">코드로 넣기</button>
        </div>
        <div class="code prompt" id="fp-ai" role="tabpanel" aria-labelledby="ft-ai">
          <button type="button" class="copy">복사</button>
          <span class="ln"><span class="k">quiry.me/docs/term-consent</span> 를 읽고 quiry 약관과 동의 모듈을 붙여 줘. 가입 폼 아래에 <span class="s">privacy</span>, <span class="s">marketing_email</span> 동의 체크를 두고, 푸터에 <span class="s">privacy</span> 약관 링크를 달아 줘. 로그인한 회원이면 누구인지 quiry에 알려 줘.</span>
        </div>
        <div class="code" id="fp-code" role="tabpanel" aria-labelledby="ft-code" hidden="">
          <button type="button" class="copy">복사</button>
          <span class="ln"><span class="k">&lt;!-- 설치 코드의 data-modules 에 term 을 더해요 --&gt;</span></span>
          <span class="ln">&lt;script src=<span class="s">"https://quiry.me/core.js"</span></span>
          <span class="ln">  data-workspace=<span class="s">"my-team"</span> data-modules=<span class="s">"term"</span></span>
          <span class="ln">  data-widget=<span class="s">"my-site"</span> async&gt;&lt;/script&gt;</span>
          <span class="ln">&nbsp;</span>
          <span class="ln"><span class="k">&lt;!-- 가입 폼: 동의 체크 --&gt;</span></span>
          <span class="ln">&lt;div data-quiry-consent=</span>
          <span class="ln">  <span class="s">"privacy,marketing_email"</span>&gt;&lt;/div&gt;</span>
          <span class="ln">&nbsp;</span>
          <span class="ln"><span class="k">&lt;!-- 푸터: 약관 열기 --&gt;</span></span>
          <span class="ln">&lt;a href=<span class="s">"#"</span> data-quiry-term=<span class="s">"privacy"</span>&gt;</span>
          <span class="ln">  개인정보 수집·이용&lt;/a&gt;</span>
        </div>
      </div>
      <div class="site" aria-label="가입 화면에 붙은 동의 체크와 사이트 아래쪽 약관 링크">
        <div class="page" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="fcard" style="left:90px;top:56px;width:380px">
          <h4>회원가입</h4>
          <label class="fq"><span>이메일</span><span class="fin">seoyeon@hanbit.kr</span></label>
          <label class="fq"><span>비밀번호</span><span class="fin">········</span></label>
          <div class="cks"><span class="ck "><i></i>개인정보 수집·이용 동의<u>전문 보기</u></span><span class="ck off"><i></i>마케팅·광고 정보 수신(메일)<u>전문 보기</u></span></div>
          <span class="fsend" style="margin-bottom:10px">가입하기</span>
        </div>
        <div class="foot2"><span>한빛</span><u>이용약관</u><u>개인정보 수집·이용</u></div>
      </div>
    </div>
  </section>
`;
