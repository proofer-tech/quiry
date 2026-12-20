// link 랜딩 본문. 시안 design/snapshot/boards/LinkLanding.dc.html 의 마크업을 그대로 옮겼다(정적, 신뢰한 문자열).
// ponytail: form 랜딩처럼 JSX 로 풀지 않고 문자열로 둔다. 패밀리 섹션과 바닥은 공용 컴포넌트가 그린다
// 예시 링크: 시안 문구의 link.quiry.me/Ev2rH5. 운영에 이 링크가 있어야 한다
const EXAMPLE = "https://link.quiry.me/Ev2rH5";
// 결제 플래그가 꺼져 있는 동안 Business 시작하기 버튼은 도입 문의(quiry.me)로 간다
const CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>`;
// 크레딧 표기(시안 CmpCreditCost). 숫자는 시안 값이고 서버의 plans 값이 이 앱에 없어서 이 섹션에서만 쓴다
const ccc = (n: number | string, tone = "default") =>
  `<span class="ccc" data-tone="${tone}" role="img" aria-label="${tone === "none" ? n : `${n} 크레딧`}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.8 9.2a4 4 0 1 0 0 5.6"/></svg><span>${n}</span></span>`;
export const LINK_LANDING_HTML = `
  <header class="hd">
    <div class="wrap">
      <a class="wm" href="#" aria-label="quiry 링크"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 20 932 370"><path d="M150,140 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V300 C150,340 192,340 192,310 C192,290 174,272 152,264 C182,256 210,210 222,142" fill="none" stroke="#344FE0" stroke-width="24" stroke-linecap="butt" stroke-linejoin="round"></path><circle cx="150" cy="140" r="12.0" fill="#344FE0"></circle><path d="M222,142 V228 A32,32 0 0 0 286,228 V142 V234 A26,26 0 0 0 338,234 V152 C338,128 312,112 312,88 C312,54 364,54 364,88 C364,112 338,128 338,152 V234 A26,26 0 0 0 390,234 V188 C390,154 416,138 442,146 C462,153 456,184 472,184 C484,184 488,162 490,142 V228 A32,32 0 0 0 554,228 V142 V326 C554,372 512,378 490,354" fill="none" stroke="#5B6172" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"></path><g transform="translate(646 284) scale(0.58) translate(0 -260)"><path d="M26,60 V230 C26,256 44,262 60,254 M110,142 V260 M170,260 V142 M170,196 C170,160 192,142 220,142 C248,142 270,160 270,196 V260 M330,60 V260 M410,142 L334,214 M360,190 L416,260" fill="none" stroke="#0A7BC4" stroke-width="31" stroke-linecap="round" stroke-linejoin="round"></path><circle cx="110" cy="92" r="19" fill="#0A7BC4"></circle></g></svg></a>
      <nav aria-label="주요 메뉴">
        <a href="#how">링크가 고객으로</a>
        <a href="#ai">AI로 만들기</a>
        <a href="#pricing">요금</a>
        <a href="#faq">자주 묻는 질문</a>
      </nav>
      <span class="sp"></span>
      <div class="acts">
        <a class="btn sm ghost" href="/login?next=/console">로그인</a>
        <a class="btn sm" href="/login?next=/console">무료로 시작하기</a>
      </div>
    </div>
  </header>

  <svg class="lead-thread" aria-hidden="true"><path></path></svg>
  <svg class="bow" viewBox="-52 -40 104 96" aria-hidden="true"><path d="M0 0 C-10 -22 -46 -26 -44 -4 C-42 14 -16 10 0 0"></path><path d="M0 0 C10 -22 46 -26 44 -4 C42 14 16 10 0 0"></path><path d="M-2 2 C-8 18 -18 34 -28 48"></path><path d="M2 2 C8 18 18 34 28 48"></path><circle cx="0" cy="0" r="6"></circle></svg>
  <section class="hero" aria-labelledby="hero-t">
    <div class="deco" aria-hidden="true">
      <span class="stk" style="--bg:var(--c-sky);--r:-6deg;left:132px;top:104px;width:112px"><img src="/avatars/seal.webp" alt="" width="256" height="256"></span>
      <div class="pair me" style="left:56px;top:372px"><p class="bub me"><span class="who">김서연 · 오후 1:40</span>명함 QR 찍고 들어왔어요</p><span class="stk" style="--bg:var(--c-orange);--r:6deg;"><img src="/avatars/fox.webp" alt="" width="256" height="256"></span></div>
      <span class="stk" style="--bg:var(--c-yellow);--r:6deg;right:150px;top:96px;width:96px"><img src="/avatars/panda.webp" alt="" width="256" height="256"></span>
      <div class="pair team" style="right:56px;top:372px"><span class="stk" style="--bg:var(--c-sky);--r:-4deg;"><img src="/avatars/otter.webp" alt="" width="256" height="256"></span><p class="bub team"><span class="who">이지원 · 오후 2:14</span>박람회에서 뵌 분이시죠? 견적 바로 보내 드릴게요.</p></div>
    </div>
    <div class="wrap txt">
      <h1 id="hero-t"><span class="ln"><span class="li">링크를 누른 사람이</span></span><span class="ln"><span class="li hl">고객이 됐는지 아시나요?<svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 C18 2 34 9 52 5 S84 2 100 5"></path></svg><b aria-hidden="true"></b></span></span></h1>
      <p class="lead">단축 URL과 QR에 어디서 왔는지 담아 두세요.<br>그 방문자가 문의를 남기면 고객 기록에 링크가 같이 붙어요.</p>
      <div class="cta">
        <form class="shorten" action="/console" method="get" novalidate role="search" aria-label="짧은 링크 만들기">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          <label class="sr" for="lp-url">줄일 주소</label>
          <input id="lp-url" name="link_url" type="text" inputmode="url" placeholder="줄일 주소를 붙여 넣으세요" autocomplete="url" spellcheck="false">
          <button class="btn" type="submit">짧게 만들기</button>
        </form>
        <p class="err" role="alert" hidden></p>
        <p class="sub"><span>만든 링크는 로그인해서 저장해요. 무료예요.</span><a href="${EXAMPLE}">예시 링크 눌러 보기</a></p>
      </div>
    </div>
    <div class="wrap">
      <figure class="tile" aria-label="명함 QR 링크를 만들고, 그 링크로 들어온 김서연 님의 설문 접수가 고객 기록에 링크와 함께 쌓인 모습">
        <img class="hshot" loading="lazy" width="1280" height="1544" src="/link/new-link.webp" alt="quiry link 새 링크 창: 줄일 주소, 이름, UTM 키와 값" style="left:96px;top:56px;width:440px">
        <svg style="position:absolute;left:532px;top:300px;width:140px;height:80px;overflow:visible" viewBox="0 0 140 80" aria-hidden="true"><path d="M0 60 C50 70 80 10 136 16" fill="none" stroke="#0A7BC4" stroke-width="4" stroke-linecap="round"></path><circle cx="136" cy="16" r="7" fill="#0A7BC4"></circle></svg>
        <img class="hshot" loading="lazy" width="1260" height="600" src="/link/contact-activity.webp" alt="quiry.me 고객 활동: 링크로 들어옴 카드와 그 뒤의 설문 제출" style="left:668px;top:200px;width:520px">
      </figure>
    </div>
  </section>

  <section class="sec" id="how" aria-labelledby="how-t">
    <div class="wrap">
      <div class="head"><h2 id="how-t">링크를<br>누르고 나면</h2></div>
      <div class="scenes">
        <svg class="thread" viewBox="0 0 1200 1680" preserveAspectRatio="none" aria-hidden="true">
          <path d="M880 480 C880 560 320 520 320 600 L320 1080 C320 1160 880 1120 880 1200"></path>
          <circle cx="880" cy="480" r="7"></circle><circle cx="320" cy="600" r="7"></circle><circle cx="320" cy="1080" r="7"></circle><circle cx="880" cy="1200" r="7"></circle>
        </svg>

        <div class="scene">
          <div class="st">
            <span class="when"><b>1</b>누른 순간</span>
            <h3>누가 어디서 왔는지<br>바로 보여요</h3>
            <p>누를 때마다 시각, 출처, 기기, 지역, UTM 값이 기록돼요. 광고 클릭 ID와 QR 스캔 여부도 함께 남고, IP 주소는 저장하지 않아요.</p>
          </div>
          <div class="pic" style="--bg:var(--c-yellow)">
            <img class="shot" loading="lazy" src="/link/click-log.webp" alt="링크 상세의 접속 기록: 누를 때마다 시각, 들어온 곳, UTM, 기기, 지역, 이어진 quiry 고객이 한 줄씩">
            <span class="stk" style="--bg:var(--c-sky);--r:-8deg;right:28px;bottom:24px" aria-hidden="true"><img src="/avatars/otter.webp" alt="" width="256" height="256" loading="lazy"></span>
          </div>
        </div>

        <div class="scene rev">
          <div class="st">
            <span class="when"><b>2</b>문의를 남기면</span>
            <h3>문의가 오면<br>처음 누른 링크가 따라와요</h3>
            <p>링크로 들어온 방문자가 설문을 내거나 대화를 시작하면 고객 활동에 그 클릭이 함께 보여요. 30일 안에 다시 와서 문의해도 처음 눌렀던 링크와 이어져요.</p>
          </div>
          <div class="pic" style="--bg:var(--c-pink)">
            <img class="shot" loading="lazy" src="/link/contact-activity.webp" alt="quiry.me 고객 활동: 설문 제출 바로 전에 링크로 들어옴 카드(링크드인 quiry 출시 글)">
            <span class="stk" style="--bg:var(--c-orange);--r:9deg;right:36px;top:32px" aria-hidden="true"><img src="/avatars/fox.webp" alt="" width="256" height="256" loading="lazy"></span>
          </div>
        </div>

        <div class="scene">
          <div class="st">
            <span class="when"><b>3</b>링크끼리 비교</span>
            <h3>클릭 말고<br>고객 수로 비교해요</h3>
            <p>링크마다 클릭 수 옆에 고객이 된 사람 수가 있어요. 숫자를 누르면 그 고객들의 기록이 열려요.</p>
          </div>
          <div class="pic" style="--bg:var(--c-sky)">
            <img class="shot" loading="lazy" src="/link/link-list.webp" alt="링크 목록: 링크마다 클릭, 방문자, 이어진 고객 수">
            <span class="stk" style="--bg:var(--c-blue);--r:-6deg;right:20px;bottom:20px" aria-hidden="true"><img src="/avatars/penguin.webp" alt="" width="256" height="256" loading="lazy"></span>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="moments" id="open" aria-label="다른 URL 단축 서비스를 쓰던 때는">
    <span class="stk" style="--bg:var(--c-yellow);--r:-10deg;right:56px;top:20px;width:104px" aria-hidden="true"><img src="/avatars/panda.webp" alt="" width="256" height="256" loading="lazy"></span>
    <span class="stk" style="--bg:var(--c-lime);--r:8deg;right:196px;bottom:72px;width:96px" aria-hidden="true"><img src="/avatars/deer.webp" alt="" width="256" height="256" loading="lazy"></span>
    <div class="wrap">
      <span class="kick">다른 URL 단축 서비스를 쓰던 때는</span>
      <ul>
        <li><span class="big">클릭 수에서 끝나던 통계</span><span class="note">몇 번 눌렸는지는 알아도 누가 문의했는지는 몰랐습니다.</span></li>
        <li><span class="big">손으로 붙이던 UTM</span><span class="note">주소 뒤에 utm_source를 직접 적다가 오타가 났습니다.</span></li>
        <li><span class="big">따로 뽑던 QR</span><span class="note">QR 생성기 이미지는 주소를 바꾸면 다시 인쇄해야 했습니다.</span></li>
        <li><span class="big">물어봐야 알던 유입 경로</span><span class="note">상담 중에 어디서 보고 오셨는지 고객에게 물었습니다.</span></li>
      </ul>
      <p class="end">링크도 고객 기록에 남기세요</p>
    </div>
  </section>

  <section class="sec fill" id="ai" aria-labelledby="fill-t">
    <div class="wrap grid">
      <div class="txt">
        <span class="kick">코딩 AI로 만들기</span>
        <h2 id="fill-t">링크와 QR은<br>AI에게 말로 맡기세요</h2>
        <p>quiry를 연결한 Claude나 Cursor에 아래 문장을 보내면 짧은 링크와 QR을 만들어 줍니다. 사이트에 quiry 설치 코드가 이미 있다면 링크로 온 방문자를 잇는 데 더 할 일은 없어요.</p>
        <div class="ctabs" role="tablist" aria-label="만드는 방법">
          <button type="button" role="tab" id="ft-ai" aria-selected="true" aria-controls="fp-ai">AI에게 부탁</button>
          <button type="button" role="tab" id="ft-code" aria-selected="false" aria-controls="fp-code" tabindex="-1">사이트 쪽 코드</button>
        </div>
        <div class="code prompt" id="fp-ai" role="tabpanel" aria-labelledby="ft-ai">
          <button type="button" class="copy">복사</button>
          <span class="ln">quiry 링크로 <span class="s">proofer.tech/pricing</span> 짧은 링크를 만들어 줘. 출처는 <span class="s">card</span>, 매체는 <span class="s">qr</span>, 캠페인은 <span class="s">2026-kfair</span> 로 하고, 명함에 넣을 QR을 가운데 로고 넣은 SVG로 받아 줘.</span>
        </div>
        <div class="code" id="fp-code" role="tabpanel" aria-labelledby="ft-code" hidden="">
          <button type="button" class="copy">복사</button>
          <span class="ln"><span class="k">&lt;!-- quiry 코어만 있으면 돼요. 이미 쓰는 설치 코드도 그대로 --&gt;</span></span>
          <span class="ln">&lt;script src=<span class="s">"https://quiry.me/core.js"</span></span>
          <span class="ln">  data-workspace=<span class="s">"my-team"</span> async&gt;&lt;/script&gt;</span>
          <span class="ln">&nbsp;</span>
          <span class="ln"><span class="k">// link.quiry.me/Ev2rH5 를 누르면</span></span>
          <span class="ln"><span class="k">// proofer.tech/pricing?utm_source=card&amp;qlk=c_8f2a 로 도착</span></span>
          <span class="ln"><span class="k">// 설치 코드가 qlk 를 30일 기억하고 주소창에서 지워요</span></span>
        </div>
      </div>
      <div class="site qrs" aria-label="만든 링크의 QR 카드와, 그 QR을 넣은 명함">
        <div class="card2" style="left:24px;top:336px"><b>이지원</b><span>프루퍼 · 고객 성공</span><small>proofer.tech</small><span class="mq"><svg viewBox="0 0 29 29" width="100%" height="100%" shape-rendering="crispEdges" aria-hidden="true"><path fill="#0B1020" d="M0 0h7v7H0zM1 1v5h5V1zM2 2h3v3H2zM22 0h7v7h-7zm1 1v5h5V1zm1 1h3v3h-3zM0 22h7v7H0zm1 1v5h5v-5zm1 1h3v3H2zM9 0h1v2H9zm2 1h2v1h-2zm3 0h1v3h-1zm2 1h2v2h-2zm2-2h2v1h-2zM9 4h3v1H9zm4 1h2v2h-2zm4 1h1v3h-1zm2 0h2v1h-2zM9 7h1v1H9zm2 0h1v2h-1zm4 1h2v1h-2zm4 0h1v2h-1zM0 9h2v1H0zm3 0h3v1H3zm4 0h1v2H7zm2 1h2v1H9zm4 0h1v1h-1zm3 0h3v2h-3zm5 0h2v1h-2zm3-1h2v2h-2zm3 0h2v1h-2zM1 11h2v2H1zm4 1h2v1H5zm4 1h1v2H9zm2 0h3v1h-3zm6 1h2v1h-2zm4-1h1v3h-1zm2 1h3v1h-3zM0 15h3v1H0zm5 0h2v2H5zm4 2h2v1H9zm3-1h1v2h-1zm2 0h3v1h-3zm5 1h2v2h-2zm3-1h3v1h-3zm4 1h2v2h-2zM1 18h2v2H1zm5 1h3v1H6zm5 0h1v2h-1zm2 1h2v1h-2zm4-1h1v2h-1zm4 1h2v1h-2zm4 0h1v2h-1zM9 22h2v1H9zm3 1h2v2h-2zm3-1h1v1h-1zm2 1h3v1h-3zm4 0h1v3h-1zm2 1h2v1h-2zm3-1h2v2h-2zM9 25h1v2H9zm2 1h2v1h-2zm4 0h3v1h-3zm4 1h1v2h-1zm3 0h3v1h-3zM10 28h4v1h-4zm6 0h2v1h-2z"/></svg></span></div>
        <div class="qrcard" style="left:300px;top:40px;width:290px">
          <div class="qh"><b>명함 QR</b><span>클릭 214</span></div>
          <div class="qb"><svg viewBox="0 0 29 29" width="100%" height="100%" shape-rendering="crispEdges" aria-hidden="true"><path fill="#0B1020" d="M0 0h7v7H0zM1 1v5h5V1zM2 2h3v3H2zM22 0h7v7h-7zm1 1v5h5V1zm1 1h3v3h-3zM0 22h7v7H0zm1 1v5h5v-5zm1 1h3v3H2zM9 0h1v2H9zm2 1h2v1h-2zm3 0h1v3h-1zm2 1h2v2h-2zm2-2h2v1h-2zM9 4h3v1H9zm4 1h2v2h-2zm4 1h1v3h-1zm2 0h2v1h-2zM9 7h1v1H9zm2 0h1v2h-1zm4 1h2v1h-2zm4 0h1v2h-1zM0 9h2v1H0zm3 0h3v1H3zm4 0h1v2H7zm2 1h2v1H9zm4 0h1v1h-1zm3 0h3v2h-3zm5 0h2v1h-2zm3-1h2v2h-2zm3 0h2v1h-2zM1 11h2v2H1zm4 1h2v1H5zm4 1h1v2H9zm2 0h3v1h-3zm6 1h2v1h-2zm4-1h1v3h-1zm2 1h3v1h-3zM0 15h3v1H0zm5 0h2v2H5zm4 2h2v1H9zm3-1h1v2h-1zm2 0h3v1h-3zm5 1h2v2h-2zm3-1h3v1h-3zm4 1h2v2h-2zM1 18h2v2H1zm5 1h3v1H6zm5 0h1v2h-1zm2 1h2v1h-2zm4-1h1v2h-1zm4 1h2v1h-2zm4 0h1v2h-1zM9 22h2v1H9zm3 1h2v2h-2zm3-1h1v1h-1zm2 1h3v1h-3zm4 0h1v3h-1zm2 1h2v1h-2zm3-1h2v2h-2zM9 25h1v2H9zm2 1h2v1h-2zm4 0h3v1h-3zm4 1h1v2h-1zm3 0h3v1h-3zM10 28h4v1h-4zm6 0h2v1h-2z"/></svg><span class="mid"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></span></span></div>
          <div class="url lnk-pre fl-pre"><span>link.quiry.me/<b>Ev2rH5</b></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg></div>
          <div class="dl"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>SVG</span><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>PNG</span></div>
        </div>
      </div>
    </div>
  </section>

  <section class="sec price" id="pricing" aria-labelledby="price-t">
    <div class="wrap">
      <div class="deco" aria-hidden="true">
        <span class="stk" style="--bg:var(--c-sky);--r:-6deg;left:40px;top:-8px"><img src="/avatars/seal.webp" alt="" width="256" height="256" loading="lazy"></span>
        <span class="stk" style="--bg:var(--c-pink);--r:7deg;right:56px;top:40px"><img src="/avatars/rabbit.webp" alt="" width="256" height="256" loading="lazy"></span>
      </div>
      <div class="head">
        <h2 id="price-t">무료로 링크를 만들어 보세요</h2>
        <p>사이트에서 <a class="sib" href="https://quiry.me">quiry 문의 위젯</a>을 쓰는 팀은 지금 워크스페이스와 요금제 그대로 씁니다.</p>
      </div>
      <div class="plans">
        <div class="plan">
          <span class="stk" style="--bg:var(--c-sky);--r:-6deg;" aria-hidden="true"><img src="/avatars/otter.webp" alt="" width="256" height="256" loading="lazy"></span>
          <span class="nm">Free</span>
          <span class="pr num">0원</span>
          <span class="for">링크 유입을 처음 재 보는 팀</span>
          <ul>
            <li>${CHECK}<span>3초 화면 링크는 클릭이 무료<small>이동 전에 quiry 화면을 3초 보여 주고 원래 주소로 갑니다</small></span></li>
            <li>${CHECK}단축 URL과 QR (SVG, PNG)</li>
            <li>${CHECK}UTM 입력 도우미와 클릭 기록</li>
            <li>${CHECK}고객 활동에 들어온 링크 남기기</li>
            <li>${CHECK}<span>매달 10만 크레딧<small>문의, 폼, 발송과 함께 써요</small></span></li>
          </ul>
          <a class="btn" href="/login?next=/console">Free로 시작하기</a>
        </div>
        <div class="plan pro">
          <span class="nm">Business</span>
          <span class="pr num">49,000원<small>/월, VAT 별도</small></span>
          <span class="for">광고와 인쇄물에 링크를 많이 쓰는 팀</span>
          <ul>
            <li class="base">${CHECK}Free의 모든 기능</li>
            <li>${CHECK}<span>링크마다 3초 화면 끄고 바로 이동<small>바로 이동 링크는 클릭 1회에 ${ccc(1,"dark")}</small></span></li>
            <li>${CHECK}<span>매달 100만 크레딧, 모자라면 충전<small>바로 이동 링크만 쓰면 클릭 100만 회</small></span></li>
            <li>${CHECK}QR 가운데 우리 로고</li>
            <li>${CHECK}워크스페이스 제한 없음, 고객 연락처 10만 명</li>
          </ul>
          <a class="btn" href="https://quiry.me">Business 시작하기</a>
        </div>
        <div class="plan ptn">
          <span class="nm">Partner</span>
          <span class="pr">별도 과금</span>
          <span class="for">계약과 전담 지원이 필요한 기업</span>
          <ul>
            <li class="base">${CHECK}Business의 모든 기능</li>
            <li>${CHECK}크레딧과 워크스페이스는 계약한 만큼</li>
            <li>${CHECK}고객 연락처 한도 협의</li>
            <li>${CHECK}주문서 계약, 청구와 정산 협의</li>
          </ul>
          <a class="btn" href="https://quiry.me">도입 문의</a>
        </div>
      </div>
      <div class="crs">
        <h3 id="crs-t">크레딧은 이렇게 빠져요</h3>
        <ul><li>3초 화면 링크 클릭${ccc("무료","none")}</li><li>바로 이동 링크 클릭${ccc(1)}</li><li>링크로 들어온 문의 대화 1건${ccc(90)}</li></ul>
        <p>QR 스캔도 링크 클릭과 같아요. 크레딧을 다 쓰면 바로 이동 링크도 3초 화면을 거쳐 원래 주소로 가요. 링크는 멈추지 않아요.</p>
      </div>
    </div>
  </section>

  <section class="sec faq" id="faq" aria-labelledby="faq-t">
    <div class="wrap grid">
      <h2 id="faq-t">도입 전에<br>자주 묻는 질문</h2>
      <div>
        <details open=""><summary>Bitly 같은 URL 단축 서비스와 뭐가 다른가요?</summary><p>클릭 수와 지역, 기기는 비슷하게 보여 줍니다. quiry 링크는 그 방문자가 문의나 설문을 남기면 고객 기록에 어느 링크로 왔는지를 붙여 줍니다. 내 도메인을 짧은 주소로 쓰는 기능은 아직 없습니다.</p></details>
        <details><summary>URL 단축은 무료인가요?</summary><p>네. Free 요금제로 단축 URL과 QR을 만들고 클릭 기록까지 봅니다. Free에서는 이동 전에 quiry 화면이 3초 보이고, 이런 링크는 몇 번을 눌러도 크레딧이 빠지지 않습니다.</p></details>
        <details><summary>Free에서 나오는 quiry 화면은 뭔가요?</summary><p>링크를 누르면 3초 동안 quiry 링크 화면이 보이고 원래 주소로 넘어갑니다. 이동할 곳의 도메인을 함께 보여 줘서 방문자가 안심하고 넘어가요. Business는 링크마다 이 화면을 끄고 바로 보낼 수 있고, 바로 이동 링크는 클릭 1회에 1 크레딧이 빠져요.</p></details>
        <details><summary>크레딧을 다 쓰면 링크가 멈추나요?</summary><p>멈추지 않아요. 바로 이동 링크도 3초 화면을 거쳐 원래 주소로 갑니다. 충전하거나 다음 달 1일에 크레딧이 채워지면 다시 바로 이동해요.</p></details>
        <details><summary>quiry 설치 코드가 없는 사이트로도 보낼 수 있나요?</summary><p>네. 클릭 기록과 UTM은 어디로 보내든 남습니다. 고객 기록에 이어 붙이는 건 quiry 설치 코드가 있는 사이트, quiry 폼, quiry 대화 페이지로 보낼 때만 됩니다.</p></details>
        <details><summary>UTM은 어떻게 붙나요?</summary><p>링크를 만들 때 고른 출처, 매체, 캠페인이 도착 주소 뒤에 붙습니다. 자주 쓰는 값은 고르기만 하면 되고 소문자로 맞춰 줘서 GA4 보고서가 둘로 갈리지 않아요. 원래 주소에 UTM이 이미 있으면 그 값을 그대로 둡니다.</p></details>
        <details><summary>방문자 개인정보는 어떻게 다루나요?</summary><p>IP 주소는 저장하지 않습니다. 방문자 수는 하루마다 바뀌는 값으로 셉니다. 고객과 이어지는 건 방문자가 문의나 설문에 연락처를 직접 남겼을 때뿐입니다.</p></details>
        <details><summary>인쇄한 뒤에 도착 주소를 바꿀 수 있나요?</summary><p>네. 도착 주소는 언제든 바꿉니다. 짧은 주소와 QR은 그대로라서 이미 뽑은 명함과 포스터를 계속 씁니다.</p></details>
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
    <h2 id="band-t">다음 캠페인 링크부터는<br>고객까지 이어 보세요</h2>
    <p>링크를 만들고 QR을 내려받아 보세요. 문의가 오면 어느 링크로 왔는지 고객 기록에서 보입니다.</p>
    <div class="cta">
      <a class="btn" href="/login?next=/console">무료로 시작하기</a>
      <a class="btn line" href="https://quiry.me">도입 문의</a>
    </div>
  </section>
`;
