// term 랜딩 이야기 세 장면(#how). 시안 TermLanding.dc.html 마크업이다(정적, 신뢰한 문자열).
export const HOW_HTML = `
  <section class="sec" id="how" aria-labelledby="how-t">
    <div class="wrap">
      <div class="head"><h2 id="how-t">약관을 쓰고<br>동의를 받기까지</h2></div>
      <div class="scenes">
        <svg class="thread" viewBox="0 0 1200 1680" preserveAspectRatio="none" aria-hidden="true">
          <path d="M880 480 C880 560 320 520 320 600 L320 1080 C320 1160 880 1120 880 1200"></path>
          <circle cx="880" cy="480" r="7"></circle><circle cx="320" cy="600" r="7"></circle><circle cx="320" cy="1080" r="7"></circle><circle cx="880" cy="1200" r="7"></circle>
        </svg>

        <div class="scene">
          <div class="st">
            <span class="when"><b>1</b>약관 쓰기</span>
            <h3>템플릿 초안을 고쳐<br>약관을 배포합니다</h3>
            <p>개인정보 수집·이용과 광고 수신 동의는 템플릿 초안으로 시작합니다. 이용약관은 직접 쓰거나 쓰던 AI에게 초안을 맡깁니다. 배포하면 공개 주소가 생깁니다.</p>
          </div>
          <div class="pic" style="--bg:var(--c-yellow)">
            <div class="tbl" style="left:40px;top:84px;width:560px">
              <div class="th"><b>약관과 동의</b><span class="n">hanbit.kr</span><span class="csv">템플릿에서 추가</span></div>
              <table>
                <thead><tr><th style="font-family:inherit">항목</th><th style="font-family:inherit">현재 버전</th><th style="font-family:inherit">동의한 고객</th></tr></thead>
                <tbody>
                  <tr class="new"><td>야간 광고 수신 동의</td><td><span class="dr">초안</span></td><td>-</td></tr>
                  <tr><td>이용약관</td><td>20261214-1</td><td>1,640명</td></tr>
                  <tr><td>개인정보 수집·이용 동의</td><td>20261120-1</td><td>1,902명</td></tr>
                  <tr><td>마케팅·광고 정보 수신(메일)</td><td>20261210-1</td><td>1,284명</td></tr>
                </tbody>
              </table>
            </div>
            <span class="stk" style="--bg:var(--c-sky);--r:-8deg;left:36px;bottom:28px" aria-hidden="true"><img src="/avatars/otter.webp" alt="" width="256" height="256"></span>
          </div>
        </div>

        <div class="scene rev">
          <div class="st">
            <span class="when"><b>2</b>동의 받기</span>
            <h3>보던 화면 위에서<br>약관을 읽고 동의합니다</h3>
            <p>전문 보기를 누르면 약관이 모달로 열립니다. 고객이 체크를 켜면 동의로, 끄면 철회로 남습니다. 약관 버전과 시각, 받은 곳도 함께 저장합니다.</p>
          </div>
          <div class="pic" style="--bg:var(--c-pink)">
            <div class="tm" style="left:80px;top:56px;width:480px">
              <div class="mh"><b>이용약관</b><span>20261214-1 · 2026. 12. 14 시행</span></div>
              <div class="mb2">
                <div class="from"><b>제1조 (목적)</b><p>이 약관은 한빛이 제공하는 채용 대행 서비스의 이용 조건을 정합니다.</p></div>
                <div class="ans"><b>제2조 (신청과 확정)</b><p>신청은 신청서를 제출한 때 접수되고, 회사가 확정 메일을 보낸 때 확정됩니다.</p></div>
                <div class="rep"><b>제3조 (취소와 환불)</b><p>시작 7일 전까지 취소하면 전액을 환불합니다.</p></div>
              </div>
              <div class="by"><span>이전 버전 보기 · 공개 주소에서 열기</span><span>quiry 약관과 동의로 게시</span></div>
            </div>
            <span class="stk" style="--bg:var(--c-orange);--r:9deg;right:36px;top:24px" aria-hidden="true"><img src="/avatars/fox.webp" alt="" width="256" height="256"></span>
          </div>
        </div>

        <div class="scene">
          <div class="st">
            <span class="when"><b>3</b>약관 바꾸기</span>
            <h3>약관이 바뀌면<br>동의한 고객에게 알립니다</h3>
            <p>새 버전을 배포할 때 알리기를 고르면 시행 7일 전에 메일이 나갑니다. 고객에게 불리한 변경은 30일 전에 나갑니다. 바뀐 조항은 메일에 저절로 들어갑니다.</p>
          </div>
          <div class="pic" style="--bg:var(--c-sky)">
            <div class="hcard" style="left:80px;top:60px;width:480px">
              <div class="hh" style="border-bottom:1px solid #E9EBF2"><img src="/avatars/otter.webp" alt="" width="256" height="256" style="background:var(--c-sky)"><div><b>[한빛] 이용약관 내용이 바뀝니다</b><span>한빛 · 2027. 1. 8 오전 10:00</span></div></div>
              <div style="display:flex;flex-direction:column;gap:14px;padding:18px 20px 22px">
                <p class="from" style="font-size:14px;line-height:1.65">2027. 1. 15 부터 한빛 이용약관 내용이 바뀝니다.</p>
                <div class="diff ans"><b>바뀐 조항 · 제3조 (취소와 환불)</b><span>기존</span><div>시작 7일 전까지 취소하면 전액을 환불합니다.</div><span>변경</span><div>시작 3일 전까지 취소하면 전액을 환불합니다.</div></div>
                <div class="rep" style="font-size:13.5px;color:#3F6212"><u style="text-underline-offset:3px">새 약관 전문 보기</u>&nbsp;&nbsp;&nbsp;<u style="text-underline-offset:3px">이전 약관과 비교해 보기</u></div>
              </div>
            </div>
            <span class="stk" style="--bg:var(--c-pink);--r:-6deg;left:24px;bottom:28px" aria-hidden="true"><img src="/avatars/rabbit.webp" alt="" width="256" height="256"></span>
          </div>
        </div>
      </div>
    </div>
  </section>
`;
