// 법 대응(시안 #ad)과 도메인 연결(시안 #domain) 섹션
// 시안 design/snapshot/boards/SendLanding.dc.html 의 해당 구역 마크업을 옮겼다(정적, 신뢰한 문자열). 도메인 섹션 제목 id 는 시안이 fill-t 로 겹쳐 dom-t 로 바로잡았다.
export const LAW_DOMAIN_HTML = `
  <section class="sec law" id="ad" aria-labelledby="law-t">
    <div class="wrap grid">
      <div class="txt">
        <span class="kick">정보통신망법 대응</span>
        <h2 id="law-t">지켜야 하는 것들은<br>quiry가 챙겨볼게요</h2>
        <p>동의 확인부터 수신 거부, 광고 표기, 동의 기록까지 보내는 흐름 안에 들어 있어요. 메일마다 따로 확인할 필요가 없어요.</p>
        <ul class="sm-rules">
          <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg><span>동의가 없거나 수신을 거부한 사람, 반송된 주소는 보내기 전에 빠져요</span></li>
          <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg><span>누르면 바로 끝나는 수신 거부, 거부한 기록은 고객에 남아요</span></li>
          <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg><span>광고 메일은 제목 앞 (광고)와 메일 아래 보내는 쪽 회사 정보</span></li>
          <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg><span>밤 9시부터 아침 8시까지는 야간 광고에 동의한 사람에게만</span></li>
          <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg><span>처음 보내는 광고는 보내는 쪽 책임을 한 번 확인</span></li>
          <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg><span>언제 어느 버전에 동의했는지 quiry 약관과 동의에 남아요</span></li>
          <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg><span>동의 처리 결과 통지와 재확인 메일은 Partner에서 자동으로</span></li>
        </ul>
      </div>
      <div class="site mailv" aria-label="받는 사람이 보는 광고 메일: 제목 앞 (광고), 아래 보내는 쪽 정보와 수신 거부 링크">
        <div class="sm-mail">
          <div class="sm-mh"><span class="fr">with CTO</span><span class="t">오전 8:00</span><b><i>(광고)</i> 12월 with CTO 얼리버드, 이번 주 금요일까지</b></div>
          <div class="sm-mb"><p>서연 님, 안녕하세요.</p><i></i><i></i><i class="s"></i><span class="cta">얼리버드 신청하기</span></div>
          <div class="sm-mf"><p>(주)프루퍼 · 서울특별시 강남구 · news@proofer.tech</p><p>수신을 원하지 않으시면 <u>수신 거부</u>를 눌러 주십시오.</p><p class="by">quiry 발송으로 보냈어요</p></div>
        </div>
        <span class="sm-tag" style="right:452px;top:78px">(광고) 자동</span>
        <span class="sm-tag" style="right:452px;top:418px">보내는 쪽 정보</span>
        <span class="sm-tag" style="right:452px;top:456px">원클릭 수신 거부</span>
      </div>
    </div>
  </section>

  <section class="sec fill" id="domain" aria-labelledby="dom-t">
    <div class="wrap grid">
      <div class="txt">
        <span class="kick">도메인 연결</span>
        <h2 id="dom-t">보내는 주소는<br>우리 도메인으로</h2>
        <p>hello@우리회사.com 처럼 우리 도메인 주소로 보내요. 이 DNS 업체를 쓰면 버튼 한 번으로 값이 들어가고, 다른 곳은 값을 한 번에 복사해 붙여 넣어요.</p>
        <div class="logos"><span class="lg"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#F38020" d="M16.5088 16.8447c.1475-.5068.0908-.9707-.1553-1.3154-.2246-.3164-.6045-.499-1.0615-.5205l-8.6592-.1123a.1559.1559 0 0 1-.1333-.0713c-.0283-.042-.0351-.0986-.021-.1553.0278-.084.1123-.1484.2036-.1562l8.7359-.1123c1.0351-.0489 2.1601-.8868 2.5537-1.9136l.499-1.3013c.0215-.0561.0293-.1128.0147-.168-.5625-2.5463-2.835-4.4453-5.5499-4.4453-2.5039 0-4.6284 1.6177-5.3876 3.8614-.4927-.3658-1.1187-.5625-1.794-.499-1.2026.119-2.1665 1.083-2.2861 2.2856-.0283.31-.0069.6128.0635.894C1.5683 13.171 0 14.7754 0 16.752c0 .1748.0142.3515.0352.5273.0141.083.0844.1475.1689.1475h15.9814c.0909 0 .1758-.0645.2032-.1553l.12-.4268zm2.7568-5.5634c-.0771 0-.1611 0-.2383.0112-.0566 0-.1054.0415-.127.0976l-.3378 1.1744c-.1475.5068-.0918.9707.1543 1.3164.2256.3164.6055.498 1.0625.5195l1.8437.1133c.0557 0 .1055.0263.1329.0703.0283.043.0351.1074.0214.1562-.0283.084-.1132.1485-.204.1553l-1.921.1123c-1.041.0488-2.1582.8867-2.5527 1.914l-.1406.3585c-.0283.0713.0215.1416.0986.1416h6.5977c.0771 0 .1474-.0489.169-.126.1122-.4082.1757-.837.1757-1.2803 0-2.6025-2.125-4.727-4.7344-4.727"></path></svg>Cloudflare</span><span class="lg"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#000000" d="m12 1.608 12 20.784H0Z"></path></svg>Vercel</span><span class="lg"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#1BDBDB" d="M20.702 2.29c-2.494-1.554-5.778-1.187-8.706.654C9.076 1.104 5.79.736 3.3 2.29c-3.941 2.463-4.42 8.806-1.07 14.167 2.47 3.954 6.333 6.269 9.77 6.226 3.439.043 7.301-2.273 9.771-6.226 3.347-5.361 2.872-11.704-1.069-14.167zM4.042 15.328a12.838 12.838 0 01-1.546-3.541 10.12 10.12 0 01-.336-3.338c.15-1.98.956-3.524 2.27-4.345 1.315-.822 3.052-.87 4.903-.137.281.113.556.24.825.382A15.11 15.11 0 007.5 7.54c-2.035 3.255-2.655 6.878-1.945 9.765a13.247 13.247 0 01-1.514-1.98zm17.465-3.541a12.866 12.866 0 01-1.547 3.54 13.25 13.25 0 01-1.513 1.984c.635-2.589.203-5.76-1.353-8.734a.39.39 0 00-.563-.153l-4.852 3.032a.397.397 0 00-.126.546l.712 1.139a.395.395 0 00.547.126l3.145-1.965c.101.306.203.606.28.916.296 1.086.41 2.214.335 3.337-.15 1.982-.956 3.525-2.27 4.347a4.437 4.437 0 01-2.25.65h-.101a4.432 4.432 0 01-2.25-.65c-1.314-.822-2.121-2.365-2.27-4.347-.074-1.123.039-2.251.335-3.337a13.212 13.212 0 014.05-6.482 10.148 10.148 0 012.849-1.765c1.845-.733 3.586-.685 4.9.137 1.316.822 2.122 2.365 2.271 4.345a10.146 10.146 0 01-.33 3.334z"></path></svg>GoDaddy</span><span class="lg"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#003D8F" d="M22.182 15.499a1.7634 1.7634 0 0 1-.3536-.0358 1.8319 1.8319 0 0 1-1.2086-.8632l-.0066-.012c-.1308-.2616-.0448-.5693.2-.7162a.5236.5236 0 0 1 .2689-.0743.5327.5327 0 0 1 .4632.272.558.558 0 0 0 .018.0299l.0564.0766.0757.0765a.7385.7385 0 0 0 .3453.167.7596.7596 0 0 0 .5954-.136.7206.7206 0 0 0 .299-.5386.7441.7441 0 0 0-.207-.578s-1.5994-1.6612-1.6712-1.7382a1.9604 1.9604 0 0 1-.1929-.229c-.2256-.3198-.2962-.697-.2614-1.0702a1.7361 1.7361 0 0 1 .2253-.7397s.0732-.124.0948-.1554c.0847-.1236.2515-.2834.3658-.3726a1.8813 1.8813 0 0 1 .3069-.1844 1.7494 1.7494 0 0 1 2.2815.7041.5186.5186 0 0 1 .0553.402.5298.5298 0 0 1-.2528.3263.5082.5082 0 0 1-.2593.0705.5283.5283 0 0 1-.46-.2706.6953.6953 0 0 0-.4656-.329.721.721 0 0 0-.5645.1269.688.688 0 0 0-.267.498.6998.6998 0 0 0 .1905.5398l1.6351 1.6862a1.8284 1.8284 0 0 1 .5071 1.3931c-.0465.5243-.3071.9994-.7152 1.3053a1.8425 1.8425 0 0 1-1.0984.369m-5.175-.0006a1.7608 1.7608 0 0 0 1.7585-1.7589v-3.4787a1.7587 1.7587 0 0 0-3.5173 0v3.4786a1.7608 1.7608 0 0 0 1.7587 1.7589m0-5.9342c.3777 0 .6968.319.6968.6967v3.4786a.6977.6977 0 0 1-.6968.6968.6894.6894 0 0 1-.6968-.6968v-3.4786a.6976.6976 0 0 1 .697-.6967m-7.8986.3224v5.0804a.5309.5309 0 0 0 1.0618 0V12.09Zm2.8802 2.0255V9.0328a.531.531 0 0 1 1.0619 0v5.0828zm1.053 2.9406v.1134a.533.533 0 0 1-1.0067.2408L9.1153 9.154v-.1212a.5261.5261 0 0 1 .3028-.4772.5253.5253 0 0 1 .7088.2475Zm-7.9067.6457a1.761 1.761 0 0 0 1.7586-1.7589v-3.4786a1.7587 1.7587 0 0 0-3.5173 0v3.4786a1.7609 1.7609 0 0 0 1.7587 1.7589m0-5.9342a.707.707 0 0 1 .6968.6967v3.4786a.6968.6968 0 1 1-1.3936 0v-3.4786a.6976.6976 0 0 1 .6968-.6967M0 14.9111a.5791.5791 0 1 0 1.1581 0V9.0803a.5791.5791 0 0 0-1.1582 0z"></path></svg>IONOS</span></div>
        <div class="ctabs" role="tablist" aria-label="DNS 넣는 방법">
          <button type="button" role="tab" id="dt-auto" aria-selected="true" aria-controls="dp-auto">자동으로 넣기</button>
          <button type="button" role="tab" id="dt-code" aria-selected="false" aria-controls="dp-code" tabindex="-1">직접 넣기</button>
        </div>
        <div class="code prompt" id="dp-auto" role="tabpanel" aria-labelledby="dt-auto">
          <span class="ln">도메인을 넣으면 쓰는 DNS 업체를 알아봐요. 지원하는 곳이면 <span class="s">자동으로 넣기</span>를 눌러 그 업체에서 허용만 하면 돼요. 값이 들어가면 quiry가 인증까지 확인하고 알려 드려요.</span>
        </div>
        <div class="code" id="dp-code" role="tabpanel" aria-labelledby="dt-code" hidden="">
          <button type="button" class="copy">전부 복사</button>
          <span class="ln"><span class="k">; DKIM, 꼭 넣어요</span></span>
<span class="ln">q1._domainkey  CNAME  <span class="s">q1.dkim.amazonses.com</span></span>
<span class="ln">q2._domainkey  CNAME  <span class="s">q2.dkim.amazonses.com</span></span>
<span class="ln">q3._domainkey  CNAME  <span class="s">q3.dkim.amazonses.com</span></span>
          <span class="ln"><span class="k">; DMARC, 넣으면 스팸함에 덜 가요</span></span>
<span class="ln">_dmarc  TXT  <span class="s">"v=DMARC1; p=none;"</span></span>
        </div>
      </div>
      <div class="site dom" aria-label="도메인 인증 카드와 그 도메인 주소로 만든 보내는 사람">
        <div class="sm-card" style="left:40px;top:48px;right:40px">
          <div class="sm-h"><b>proofer.tech</b><span class="sm-ok">인증됨</span><span class="sm-sp"></span><span>Cloudflare</span></div>
          <div class="sm-b">
            <div class="sm-dns sm-li"><em><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg></em><b>DKIM</b><span>CNAME 3줄</span><small>꼭 필요</small></div>
            <div class="sm-dns sm-li"><em><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg></em><b>DMARC</b><span>TXT 1줄</span><small>권장</small></div>
            <div class="sm-dns sm-li dim"><em></em><b>MAIL FROM</b><span>고급 설정에서 켤 때만</span><small>선택</small></div>
          </div>
        </div>
        <div class="sm-card" style="left:96px;top:340px;right:96px">
          <div class="sm-h"><b>보내는 사람</b><span class="sm-sp"></span><span>사이트 프루퍼</span></div>
          <div class="sm-b sm-from"><b>with CTO</b><span>news@proofer.tech</span><small>답장은 받은 문의로</small></div>
        </div>
      </div>
    </div>
  </section>

  <section class="sec price" id="pricing" aria-labelledby="price-t">
    <div class="wrap">
      <div class="deco" aria-hidden="true">
        <span class="stk" style="--bg:var(--c-mint);--r:-6deg;left:40px;top:-8px"><img src="/_blob/1fb75b9edb3bae22beec3290040f1b04" alt=""></span>
        <span class="stk" style="--bg:var(--c-pink);--r:7deg;right:56px;top:40px"><img src="/_blob/7d34f2057c987af8e6512f58ca7e3a02" alt=""></span>
      </div>
      <div class="head">
        <h2 id="price-t">한 달 100통까지<br>무료로 보내 보세요</h2>
        <p><a class="sib" href="Landing.dc.html">quiry 문의</a>, <a class="sib" href="FormLanding.dc.html">폼</a>, <a class="sib" href="LinkLanding.dc.html">링크</a>를 쓰는 팀은 지금 워크스페이스와 요금제 그대로 씁니다.</p>
      </div>
      <div class="plans">
        <div class="plan">
          <span class="stk" style="--bg:var(--c-sky);--r:-6deg;" aria-hidden="true"><img src="/_blob/96a66e8d1d7d8c4b672fda5fe8913c52" alt=""></span>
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
          <a class="btn" href="Login.dc.html">Free로 시작하기</a>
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
          <a class="btn" href="#">도입 문의</a>
        </div>
      </div>
    </div>
  </section>
`;
