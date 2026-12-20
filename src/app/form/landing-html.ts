// form 랜딩 본문. 시안 design/snapshot/boards/FormLanding.dc.html 의 마크업을 그대로 옮겼다(정적, 신뢰한 문자열).
// ponytail: JSX 로 풀지 않고 문자열로 둔다. P2 모션 티켓이 구조를 바꿀 때 JSX 로 푼다
export const FORM_LANDING_HTML = `
  <header class="hd">
    <div class="wrap">
      <a class="wm" href="#" aria-label="quiry 폼"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 20 932 370"><path d="M150,140 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V300 C150,340 192,340 192,310 C192,290 174,272 152,264 C182,256 210,210 222,142" fill="none" stroke="#344FE0" stroke-width="24" stroke-linecap="butt" stroke-linejoin="round"/><circle cx="150" cy="140" r="12.0" fill="#344FE0"/><path d="M222,142 V228 A32,32 0 0 0 286,228 V142 V234 A26,26 0 0 0 338,234 V152 C338,128 312,112 312,88 C312,54 364,54 364,88 C364,112 338,128 338,152 V234 A26,26 0 0 0 390,234 V188 C390,154 416,138 442,146 C462,153 456,184 472,184 C484,184 488,162 490,142 V228 A32,32 0 0 0 554,228 V142 V326 C554,372 512,378 490,354" fill="none" stroke="#5B6172" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(646 284) scale(0.58) translate(0 -260)"><path d="M70,84 C62,60 26,58 26,96 V260 M0,152 H58 C80,152 92,158 100,170 M158,142 A58,58 0 1 0 158.1,142 M240,260 V190 C240,158 262,142 292,146 M318,260 V176 A30,30 0 0 1 378,176 V260 M378,176 A30,30 0 0 1 438,176 V260" fill="none" stroke="#0E7581" stroke-width="31" stroke-linecap="round" stroke-linejoin="round"/></g></svg></a>
      <nav aria-label="주요 메뉴">
        <a href="#how">답변이 대화로</a>
        <a href="#ai">AI로 붙이기</a>
        <a href="#pricing">요금</a>
        <a href="#faq">자주 묻는 질문</a>
      </nav>
      <span class="sp"></span>
      <div class="acts">
        <a class="btn sm ghost" href="/login">로그인</a>
        <a class="btn sm" href="/login">무료로 시작하기</a>
      </div>
    </div>
  </header>

  <svg class="lead-thread" aria-hidden="true"><path/></svg>
  <svg class="bow" viewBox="-52 -40 104 96" aria-hidden="true"><path d="M0 0 C-10 -22 -46 -26 -44 -4 C-42 14 -16 10 0 0"/><path d="M0 0 C10 -22 46 -26 44 -4 C42 14 16 10 0 0"/><path d="M-2 2 C-8 18 -18 34 -28 48"/><path d="M2 2 C8 18 18 34 28 48"/><circle cx="0" cy="0" r="6"/></svg>
  <section class="hero" aria-labelledby="hero-t">
    <div class="deco" aria-hidden="true">
      <span class="stk" style="--bg:var(--c-teal);--r:-6deg;left:132px;top:104px;width:112px"><img src="/avatars/seal.webp" alt=""></span>
      <div class="pair me" style="left:56px;top:372px"><p class="bub me"><span class="who">김서연 · 오후 1:52</span>견적 요청 설문에 답했어요</p><span class="stk" style="--bg:var(--c-orange);--r:6deg"><img src="/avatars/fox.webp" alt=""></span></div>
      <span class="stk" style="--bg:var(--c-yellow);--r:6deg;right:150px;top:96px;width:96px"><img src="/avatars/panda.webp" alt=""></span>
      <div class="pair team" style="right:56px;top:372px"><span class="stk" style="--bg:var(--c-sky);--r:-4deg"><img src="/avatars/otter.webp" alt=""></span><p class="bub team"><span class="who">이지원 · 오후 2:14</span>남겨 주신 내용으로 견적을 정리해 드릴게요.</p></div>
    </div>
    <div class="wrap txt">
      <h1 id="hero-t"><span class="ln"><span class="li">응답은 쌓이는데</span></span><span class="ln"><span class="li hl">연락은 늦어지고 있나요?<svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 C18 2 34 9 52 5 S84 2 100 5"></path></svg><b aria-hidden="true"></b></span></span></h1>
      <p class="lead">설문이 들어온 그 자리에서 답장하세요.<br>답한 고객과의 대화가 받은 문의에 바로 열려요.</p>
      <div class="cta">
        <a class="btn" href="/login">무료로 시작하기</a>
        <a class="btn line" href="#how">예시 설문 열어 보기</a>
      </div>
    </div>
    <div class="wrap">
      <figure class="tile" aria-label="고객이 답한 '견적 요청' 설문이 quiry 받은 문의에 대화로 들어온 모습">
        <div class="fcard" style="left:96px;top:64px;width:420px">
          <h4>견적 요청</h4>
          <p class="d">남겨 주시면 하루 안에 답장 드려요.</p>
          <label class="fq"><span>이름 <i>*</i></span><span class="fin" data-type="김서연">김서연</span></label>
          <label class="fq"><span>이메일 <i>*</i></span><span class="fin pre dm-pre">seoyeon@hanbit.kr<span class="tg">사이트가 채움</span></span></label>
          <div class="fq"><span>필요한 일</span><div class="chips"><span class="on dm-pick">채용 대행</span><span>평판 조회</span><span>기타</span></div></div>
          <label class="fq"><span>상황을 알려 주세요</span><span class="fin ta" data-type="개발자 2명, 12월 둘째 주부터 시작하고 싶어요.">개발자 2명, 12월 둘째 주부터 시작하고 싶어요.</span></label>
          <span class="fsend dm-send">보내기</span>
          <span class="fby"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h4"/></svg><span><b>quiry</b> 폼으로 만들었어요</span></span>
        </div>
        <svg class="dm-line" style="position:absolute;left:520px;top:318px;width:140px;height:80px;overflow:visible" viewBox="0 0 140 80" aria-hidden="true"><path d="M0 60 C50 70 80 10 136 16" fill="none" stroke="#0E7581" stroke-width="4" stroke-linecap="round"></path><circle cx="136" cy="16" r="7" fill="#0E7581"></circle></svg>
        <div class="ibox dm-box" style="left:668px;top:110px;width:500px">
          <div class="ih"><h5>김서연</h5><span class="svc">quiry.me 받은 문의</span></div>
          <div class="ib">
            <span class="sep from">오늘</span>
            <div class="msg ans"><img src="/avatars/fox.webp" alt="" style="background:#FCE7A1"><div class="mb"><div class="meta"><b>김서연</b><span>오후 1:52 · hanbit.kr</span></div>
              <section class="fc" aria-label="제출한 설문, 견적 요청"><header class="fc-h"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg><span><b>견적 요청</b> 설문으로 문의</span></header><dl><dt>이름</dt><dd>김서연</dd><dt>이메일</dt><dd>seoyeon@hanbit.kr</dd><dt>필요한 일</dt><dd>채용 대행</dd><dt>상황</dt><dd>개발자 2명, 12월 둘째 주부터 시작하고 싶어요.</dd></dl><footer class="fc-f"><span>질문 4개 중 4개</span><a href="#how">응답 전체 보기<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></a></footer></section></div></div>
            <div class="typing" aria-hidden="true"><span></span><span></span><span></span></div>
            <div class="rep"><div class="msg me"><div class="mb"><div class="meta"><b>이지원</b><span>오후 2:14</span></div><div class="qbub">남겨 주신 내용으로 견적을 정리해 내일 오전까지 메일로 보내 드릴게요.</div></div></div><p class="note">고객에게 이메일 알림 보냄 · 오후 2:14</p></div>
          </div>
        </div>
        <button type="button" class="replay"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>다시 보기</button>
      </figure>
    </div>
  </section>

  <section class="sec" id="how" aria-labelledby="how-t">
    <div class="wrap">
      <div class="head"><h2 id="how-t">설문에<br>답변이 들어오면</h2></div>
      <div class="scenes">
        <svg class="thread" viewBox="0 0 1200 1680" preserveAspectRatio="none" aria-hidden="true">
          <path d="M880 480 C880 560 320 520 320 600 L320 1080 C320 1160 880 1120 880 1200"></path>
          <circle cx="880" cy="480" r="7"></circle><circle cx="320" cy="600" r="7"></circle><circle cx="320" cy="1080" r="7"></circle><circle cx="880" cy="1200" r="7"></circle>
        </svg>

        <div class="scene">
          <div class="st">
            <span class="when"><b>1</b>누가 냈는지</span>
            <h3>누가 보냈는지<br>먼저 확인합니다</h3>
            <p>회원 ID나 인증한 연락처로 quiry에 있던 고객을 찾아 그 기록에 답변을 합칩니다. 11월에 남긴 교육 일정 문의도 함께 보여서 앞뒤 사정을 알고 답합니다.</p>
          </div>
          <div class="pic" style="--bg:var(--c-yellow)">
            <div class="hcard" style="left:80px;top:60px;width:480px">
              <div class="hh"><img src="/avatars/fox.webp" alt="" style="background:var(--c-orange)"><div><b>김서연</b><span>브라이트랩 · 회원 ID 확인됨</span></div></div>
<div class="feed">
                <div class="day">오늘</div>
                <div class="ev"><span class="dot f"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></span><p>'견적 요청' 설문 제출 <em>새 대화 시작</em> <span class="who">· 고객</span></p><time>13:52</time></div>
                <div class="ev"><span class="dot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></span><p>회원 ID로 기존 고객에 합침 <span class="who">· 자동</span></p><time>13:52</time></div>
                <div class="day">11월 12일</div>
                <div class="ev"><span class="dot g"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></span><p>문의 종료 <em>교육 일정 문의</em> <span class="who">· 이지원</span></p><time>14:02</time></div>
                <div class="day">10월 30일</div>
                <div class="ev"><span class="dot f"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></span><p>'뉴스레터 구독 신청' 설문 제출 <span class="who">· 고객</span></p><time>09:10</time></div>
              </div>
            </div>
            <span class="stk" style="--bg:var(--c-sky);--r:-8deg;left:36px;top:32px" aria-hidden="true"><img src="/avatars/otter.webp" alt=""></span>
          </div>
        </div>

        <div class="scene rev">
          <div class="st">
            <span class="when"><b>2</b>대화로 받기</span>
            <h3>답변 아래에서<br>답장을 씁니다</h3>
            <p>답변은 받은 문의에 대화로 들어오고 팀에는 새 문의 알림이 갑니다. 답장을 보내면 고객은 이메일 알림을 받고 그 링크로 같은 대화에 돌아옵니다.</p>
          </div>
          <div class="pic" style="--bg:var(--c-pink)">
            <div class="ibox" style="left:90px;top:56px;width:460px">
              <div class="ih"><h5>박도윤</h5><span class="chip">이메일 인증 안 됨</span></div>
              <div class="ib">
                <span class="sep from">오늘</span>
                <div class="msg ans"><img src="/avatars/rabbit.webp" alt="" style="background:var(--c-pink)"><div class="mb"><div class="meta"><b>박도윤</b><span>오전 10:12 · proofer.tech</span></div>
                  <section class="fc" aria-label="제출한 설문, 다목적 문의"><header class="fc-h"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg><span><b>다목적 문의</b> 설문으로 문의</span></header><dl><dt>회사명</dt><dd>박스튜디오</dd><dt>문의 내용</dt><dd>세금계산서 발행 되나요?</dd></dl><footer class="fc-f"><span>질문 5개 중 2개</span><a href="#how">응답 전체 보기<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></a></footer></section></div></div>
                <div class="rep"><div class="msg me"><div class="mb"><div class="meta"><b>이지원</b><span>오전 10:15</span></div><div class="qbub">네, 결제하시면 바로 발행해 드려요.</div></div></div><p class="note">고객에게 이메일 알림 보냄 · 오전 10:15</p></div>
              </div>
            </div>
            <span class="stk" style="--bg:var(--c-orange);--r:9deg;right:36px;top:32px" aria-hidden="true"><img src="/avatars/fox.webp" alt=""></span>
          </div>
        </div>

        <div class="scene">
          <div class="st">
            <span class="when"><b>3</b>표로 모으기</span>
            <h3>모아 둔 답변은<br>표로 보고 CSV로 내려받습니다</h3>
            <p>질문의 키가 열 이름이 됩니다. 줄을 누르면 그 고객과 나눈 대화를 엽니다.</p>
          </div>
          <div class="pic" style="--bg:var(--c-sky)">
            <div class="tbl" style="left:40px;top:72px;width:560px">
              <div class="th"><b>다목적 문의</b><span class="n">응답 128</span><span class="csv"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4"></path><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"></path></svg>CSV</span></div>
              <table>
                <thead><tr><th>name</th><th>email</th><th>company</th><th>제출</th><th></th></tr></thead>
                <tbody>
                  <tr class="new"><td>김서연</td><td>seoyeon@hanbit.kr</td><td>한빛</td><td>방금</td><td class="go">대화</td></tr>
                  <tr><td>박도윤</td><td>doyoon@park.studio</td><td>박스튜디오</td><td>3분 전</td><td class="go">대화</td></tr>
                  <tr><td>최유나</td><td>yuna@moa.co</td><td>모아</td><td>어제</td><td class="go">대화</td></tr>
                  <tr><td>정하람</td><td>haram@ddd.kr</td><td>디디디</td><td>12월 1일</td><td class="go">대화</td></tr>
                  <tr><td>오세진</td><td>sejin@luma.io</td><td>루마</td><td>11월 30일</td><td class="go">대화</td></tr>
                </tbody>
              </table>
            </div>
            <span class="stk" style="--bg:var(--c-blue);--r:-6deg;left:18px;bottom:28px" aria-hidden="true"><img src="/avatars/penguin.webp" alt=""></span>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="moments" id="open" aria-label="시트와 메일로 받던 때는">
    <span class="stk" style="--bg:var(--c-yellow);--r:-10deg;right:56px;top:20px;width:104px" aria-hidden="true"><img src="/avatars/panda.webp" alt=""></span>
    <span class="stk" style="--bg:var(--c-lime);--r:8deg;right:196px;bottom:72px;width:96px" aria-hidden="true"><img src="/avatars/deer.webp" alt=""></span>
    <div class="wrap">
      <span class="kick">시트와 메일로 받던 때는</span>
      <ul>
        <li><span class="big">시트에만 쌓이던 답변</span><span class="note">누가 보냈는지 시트에서 찾아야 했습니다.</span></li>
        <li><span class="big">메일 창에 따로 쓰던 답장</span><span class="note">답변을 복사해 메일에 옮겨 적었습니다.</span></li>
        <li><span class="big">사이트를 떠나던 방문자</span><span class="note">다른 주소에서 설문을 쓰고 사이트로 돌아오지 않았습니다.</span></li>
        <li><span class="big">회원에게 또 받던 이메일</span><span class="note">회원 정보가 있어도 고객이 다시 입력했습니다.</span></li>
      </ul>
      <p class="end">설문은 사이트 안에서 받으세요</p>
    </div>
  </section>

  <section class="sec fill" id="ai" aria-labelledby="fill-t">
    <div class="wrap grid">
      <div class="txt">
        <span class="kick">코딩 AI로 붙이기</span>
        <h2 id="fill-t">설치는<br>코딩 AI에게 맡기세요</h2>
        <p>Cursor, Claude Code, Lovable로 만든 사이트라면 아래 문장을 코딩 AI에 보내세요. 버튼을 누르면 설문이 모달로 열리고 로그인한 회원의 이메일은 미리 채워집니다.</p>
        <div class="ctabs" role="tablist" aria-label="넣는 방법">
          <button type="button" role="tab" id="ft-ai" aria-selected="true" aria-controls="fp-ai">AI에게 부탁</button>
          <button type="button" role="tab" id="ft-code" aria-selected="false" aria-controls="fp-code" tabindex="-1">코드로 넣기</button>
        </div>
        <div class="code prompt" id="fp-ai" role="tabpanel" aria-labelledby="ft-ai">
          <button type="button" class="copy">복사</button>
          <span class="ln"><span class="k">form.quiry.me/docs</span> 를 읽고 quiry 설문 모듈을 붙인 뒤, '요금제 상담' 버튼을 누르면 설문 <span class="s">7Kp2xQ</span> 를 모달로 열어 줘. 로그인한 회원이면 이메일을 미리 채우고, 보고 있던 요금제는 숨긴 질문 <span class="s">plan</span> 으로 넘겨 줘.</span>
        </div>
        <div class="code" id="fp-code" role="tabpanel" aria-labelledby="ft-code" hidden>
          <button type="button" class="copy">복사</button>
          <span class="ln"><span class="k">&lt;!-- quiry 설치 코드의 data-modules 에 form 을 더해요 --&gt;</span></span>
          <span class="ln">&lt;script src=<span class="s">"https://quiry.me/core.js"</span> data-workspace=<span class="s">"my-team"</span> data-modules=<span class="s">"form"</span> async&gt;&lt;/script&gt;</span>
          <span class="ln">&nbsp;</span>
          <span class="ln">Quiry.form.open(<span class="s">"7Kp2xQ"</span>, {</span>
          <span class="ln">  mode: <span class="s">"modal"</span>,</span>
          <span class="ln">  values: {</span>
          <span class="ln">    email: user.email,</span>
          <span class="ln">    plan: <span class="s">"partner"</span>  <span class="k">// 숨긴 질문</span></span>
          <span class="ln">  }</span>
          <span class="ln">});</span>
        </div>
      </div>
      <div class="site" aria-label="사이트 위에 모달로 열린 설문. 이메일이 미리 채워져 있다">
        <div class="page" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <div class="scrim" aria-hidden="true"></div>
        <div class="fcard" style="left:90px;top:48px;width:380px">
          <h4>요금제 상담</h4>
          <label class="fq"><span>이름 <i>*</i></span><span class="fin">김서연</span></label>
          <label class="fq"><span>이메일 <i>*</i></span><span class="fin pre fl-pre"><span class="v">seoyeon@hanbit.kr</span><span class="tg">사이트가 채움</span></span></label>
          <label class="fq"><span>궁금한 점</span><span class="fin ta ph">무엇이든 남겨 주세요</span></label>
          <span class="fsend">보내기</span>
          <span class="fby"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h4"/></svg><span><b>quiry</b> 폼으로 만들었어요</span></span>
        </div>
      </div>
    </div>
  </section>

  <section class="sec price" id="pricing" aria-labelledby="price-t">
    <div class="wrap">
      <div class="deco" aria-hidden="true">
        <span class="stk" style="--bg:var(--c-teal);--r:-6deg;left:40px;top:-8px"><img src="/avatars/seal.webp" alt=""></span>
        <span class="stk" style="--bg:var(--c-pink);--r:7deg;right:56px;top:40px"><img src="/avatars/rabbit.webp" alt=""></span>
      </div>
      <div class="head">
        <h2 id="price-t">무료로 설문을 만들어 보세요</h2>
        <p>사이트에서 <a class="sib" href="https://quiry.me">quiry 문의 위젯</a>을 쓰는 팀은 지금 워크스페이스와 요금제 그대로 씁니다.</p>
      </div>
      <div class="plans">
        <div class="plan">
          <span class="stk" style="--bg:var(--c-sky);--r:-6deg" aria-hidden="true"><img src="/avatars/otter.webp" alt=""></span>
          <span class="nm">Free</span>
          <span class="pr">0원</span>
          <span class="for">처음 설문을 받아 보는 팀</span>
          <ul>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>매달 10만 크레딧<small>설문만 받으면 응답 3,300건</small></span></li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>설문 1개<small>사이트 기본 설문은 개수에서 빠집니다</small></span></li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>모달, 레이어, 단독 주소와 QR</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>받은 문의로 대화 잇기</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>응답 표와 CSV 내려받기</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>설문 아래 quiry 표시</li>
          </ul>
          <a class="btn" href="/login">Free로 시작하기</a>
        </div>
        <div class="plan pro">
          <span class="nm">Business</span>
          <span class="pr">49,000원<small>/월, VAT 별도</small></span>
          <span class="for">설문을 여러 개 운영하는 팀</span>
          <ul>
            <li class="base"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Free의 모든 기능</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>매달 100만 크레딧, 모자라면 충전<small>설문만 받으면 응답 3만 3천 건</small></span></li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>설문 개수 제한 없음, 첨부 100GB</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>설문 아래 quiry 표시 끄기</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>동의 처리 결과 통지와 2년 재확인 메일</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>모든 응답과 첨부 원본 한 번에 내려받기</li>
          </ul>
          <a class="btn" href="https://quiry.me">Business 시작하기</a>
        </div>
        <div class="plan ptn">
          <span class="nm">Partner</span>
          <span class="pr">별도 과금</span>
          <span class="for">계약과 전담 지원이 필요한 기업</span>
          <ul>
            <li class="base"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Business의 모든 기능</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>크레딧과 워크스페이스는 계약한 만큼</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>고객 연락처 한도 협의</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>주문서 계약, 청구와 정산 협의</li>
          </ul>
          <a class="btn" href="https://quiry.me">도입 문의</a>
        </div>
      </div>
      <div class="crs">
        <h3 id="crs-t">크레딧은 이렇게 빠져요</h3>
        <ul><li>설문 응답 1건<span class="ccc" role="img" aria-label="30 크레딧"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.8 9.2a4 4 0 1 0 0 5.6"/></svg><span>30</span></span></li><li>동의 1건<span class="ccc" role="img" aria-label="1 크레딧"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.8 9.2a4 4 0 1 0 0 5.6"/></svg><span>1</span></span></li><li>메일 1통<span class="ccc" role="img" aria-label="10 크레딧"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.8 9.2a4 4 0 1 0 0 5.6"/></svg><span>10</span></span></li></ul>
        <p>API와 MCP는 크레딧이 빠지지 않아요. 크레딧을 다 쓰면 새 응답은 받아 두지만 잠겨요. 충전하거나 다음 달 1일이 되면 먼저 온 순서로 풀려요.</p>
      </div>
    </div>
  </section>

  <section class="sec faq" id="faq" aria-labelledby="faq-t">
    <div class="wrap grid">
      <h2 id="faq-t">도입 전에<br>자주 묻는 질문</h2>
      <div>
        <details open=""><summary>Tally나 구글 설문과 뭐가 다른가요?</summary><p>다른 도구에서는 답변이 시트나 메일에 쌓이고 연락은 따로 해야 합니다. quiry 폼에서는 답변마다 받은 문의에 대화가 열려 그 자리에서 답장하고 답한 사람은 quiry 고객 기록에 연결됩니다. 대신 결제, 서명, 조건 분기 같은 복잡한 설문 기능은 아직 없습니다.</p></details>
        <details><summary>설문에 답한 고객에게 답장할 수 있나요?</summary><p>네. 받은 문의에서 답장하면 고객이 남긴 이메일로 알림이 가고 고객은 그 링크로 같은 대화에 돌아옵니다.</p></details>
        <details><summary>quiry 문의 위젯 없이도 쓸 수 있나요?</summary><p>단독 주소와 QR은 위젯 없이도 됩니다. 사이트 위에 모달이나 레이어로 띄우려면 quiry 설치 코드의 data-modules 에 form 만 더하면 됩니다. 스크립트를 더 넣지 않아도 됩니다. 버튼에 data-quiry-form 만 달아도 열려서 자바스크립트를 몰라도 괜찮아요.</p></details>
        <details><summary>한 사람이 여러 번 답하지 못하게 할 수 있나요?</summary><p>연락처 인증을 켜면 연락처마다 한 번만 받습니다. 쓰다가 나가도 같은 연락처로 다시 열면 이어서 씁니다.</p></details>
        <details><summary>스팸은 어떻게 막나요?</summary><p>보이지 않는 함정 칸과 제출 횟수 제한으로 막습니다. 고객에게 캡차를 풀게 하지 않습니다.</p></details>
        <details><summary>Tally나 구글 설문에서 옮겨 올 수 있나요?</summary><p>네. 질문은 새로 만들고 지난 응답은 응답 탭의 가져오기로 고객과 함께 옮겨 옵니다. Tally에서 옮기는 방법은 <a href="/tally" style="color:var(--p);text-decoration:underline;text-underline-offset:3px">Tally에서 옮기기</a>에 있어요.</p></details>
      </div>
    </div>
  </section>

  <section class="band" aria-labelledby="band-t">
    <div class="row" aria-hidden="true">
      <span class="stk" style="--bg:var(--c-sky);--r:-6deg"><img src="/avatars/otter.webp" alt=""></span>
      <span class="stk" style="--bg:var(--c-orange);--r:5deg"><img src="/avatars/fox.webp" alt=""></span>
      <span class="stk" style="--bg:var(--c-pink);--r:-4deg"><img src="/avatars/rabbit.webp" alt=""></span>
      <span class="stk" style="--bg:var(--c-yellow);--r:7deg"><img src="/avatars/panda.webp" alt=""></span>
      <span class="stk" style="--bg:var(--c-mint);--r:-5deg"><img src="/avatars/seal.webp" alt=""></span>
    </div>
    <h2 id="band-t">다음 답변부터는<br>늦지 않게 답장하세요</h2>
    <p>설문을 만들고 사이트 버튼에 연결해 보세요. 답변이 오면 받은 문의에서 답장할 수 있어요.</p>
    <div class="cta">
      <a class="btn" href="/login">무료로 시작하기</a>
      <a class="btn line" href="https://quiry.me">도입 문의</a>
    </div>
  </section>
`;
