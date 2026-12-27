// MCP로 보내기 섹션(시안 #ai)
// 시안 design/snapshot/boards/SendLanding.dc.html 의 해당 구역 마크업을 옮겼다(정적, 신뢰한 문자열). 탭과 복사 버튼은 SendLandingMotion 이 건다.
// 도구 이름은 src/lib/mcp/send.ts, consent.ts 에 등록된 이름과 같다.
export const MCP_HTML = `
  <section class="sec fill" id="ai" aria-labelledby="fill-t">
    <div class="wrap grid">
      <div class="txt">
        <span class="kick">MCP로 보내기</span>
        <h2 id="fill-t">메일은 AI에게<br>말로 맡기세요</h2>
        <p>MCP를 지원하는 AI 도구라면 어디서든 quiry 발송을 연결해 쓸 수 있어요. 말로 부탁하면 받는 사람을 고르고 초안을 써서 워크스페이스 멤버에게 시험 메일까지 보내 줘요. 시험 메일은 크레딧이 빠지지 않고, 멤버가 아닌 주소가 하나라도 섞이면 아무에게도 가지 않아요. 실제로 보내거나 예약하는 일은 보내기 권한이 있는 토큰으로만 하고, 그 전에 받는 사람 수와 빠진 사람을 알려 줘요.</p>
        <div class="logos"><span class="lg"><svg viewBox="0 0 256 257" aria-hidden="true"><path fill="#d97757" d="m50.228 170.321l50.357-28.257l.843-2.463l-.843-1.361h-2.462l-8.426-.518l-28.775-.778l-24.952-1.037l-24.175-1.296l-6.092-1.297L0 125.796l.583-3.759l5.12-3.434l7.324.648l16.202 1.101l24.304 1.685l17.629 1.037l26.118 2.722h4.148l.583-1.685l-1.426-1.037l-1.101-1.037l-25.147-17.045l-27.22-18.017l-14.258-10.37l-7.713-5.25l-3.888-4.925l-1.685-10.758l7-7.713l9.397.649l2.398.648l9.527 7.323l20.35 15.75L94.817 91.9l3.889 3.24l1.555-1.102l.195-.777l-1.75-2.917l-14.453-26.118l-15.425-26.572l-6.87-11.018l-1.814-6.61c-.648-2.723-1.102-4.991-1.102-7.778l7.972-10.823L71.42 0l10.63 1.426l4.472 3.888l6.61 15.101l10.694 23.786l16.591 32.34l4.861 9.592l2.592 8.879l.973 2.722h1.685v-1.556l1.36-18.211l2.528-22.36l2.463-28.776l.843-8.1l4.018-9.722l7.971-5.25l6.222 2.981l5.12 7.324l-.713 4.73l-3.046 19.768l-5.962 30.98l-3.889 20.739h2.268l2.593-2.593l10.499-13.934l17.628-22.036l7.778-8.749l9.073-9.657l5.833-4.601h11.018l8.1 12.055l-3.628 12.443l-11.342 14.388l-9.398 12.184l-13.48 18.147l-8.426 14.518l.778 1.166l2.01-.194l30.46-6.481l16.462-2.982l19.637-3.37l8.88 4.148l.971 4.213l-3.5 8.62l-20.998 5.184l-24.628 4.926l-36.682 8.685l-.454.324l.519.648l16.526 1.555l7.065.389h17.304l32.21 2.398l8.426 5.574l5.055 6.805l-.843 5.184l-12.962 6.611l-17.498-4.148l-40.83-9.721l-14-3.5h-1.944v1.167l11.666 11.406l21.387 19.314l26.767 24.887l1.36 6.157l-3.434 4.86l-3.63-.518l-23.526-17.693l-9.073-7.972l-20.545-17.304h-1.36v1.814l4.73 6.935l25.017 37.59l1.296 11.536l-1.814 3.76l-6.481 2.268l-7.13-1.297l-14.647-20.544l-15.1-23.138l-12.185-20.739l-1.49.843l-7.194 77.448l-3.37 3.953l-7.778 2.981l-6.48-4.925l-3.436-7.972l3.435-15.749l4.148-20.544l3.37-16.333l3.046-20.285l1.815-6.74l-.13-.454l-1.49.194l-15.295 20.999l-23.267 31.433l-18.406 19.702l-4.407 1.75l-7.648-3.954l.713-7.064l4.277-6.286l25.47-32.405l15.36-20.092l9.917-11.6l-.065-1.686h-.583L44.07 198.125l-12.055 1.555l-5.185-4.86l.648-7.972l2.463-2.593l20.35-13.999z"></path></svg>Claude</span><span class="lg"><svg viewBox="0 0 256 260" aria-hidden="true"><path d="M239.184 106.203a64.72 64.72 0 0 0-5.576-53.103C219.452 28.459 191 15.784 163.213 21.74A65.586 65.586 0 0 0 52.096 45.22a64.72 64.72 0 0 0-43.23 31.36c-14.31 24.602-11.061 55.634 8.033 76.74a64.67 64.67 0 0 0 5.525 53.102c14.174 24.65 42.644 37.324 70.446 31.36a64.72 64.72 0 0 0 48.754 21.744c28.481.025 53.714-18.361 62.414-45.481a64.77 64.77 0 0 0 43.229-31.36c14.137-24.558 10.875-55.423-8.083-76.483m-97.56 136.338a48.4 48.4 0 0 1-31.105-11.255l1.535-.87l51.67-29.825a8.6 8.6 0 0 0 4.247-7.367v-72.85l21.845 12.636c.218.111.37.32.409.563v60.367c-.056 26.818-21.783 48.545-48.601 48.601M37.158 197.93a48.35 48.35 0 0 1-5.781-32.589l1.534.921l51.722 29.826a8.34 8.34 0 0 0 8.441 0l63.181-36.425v25.221a.87.87 0 0 1-.358.665l-52.335 30.184c-23.257 13.398-52.97 5.431-66.404-17.803M23.549 85.38a48.5 48.5 0 0 1 25.58-21.333v61.39a8.29 8.29 0 0 0 4.195 7.316l62.874 36.272l-21.845 12.636a.82.82 0 0 1-.767 0L41.353 151.53c-23.211-13.454-31.171-43.144-17.804-66.405zm179.466 41.695l-63.08-36.63L161.73 77.86a.82.82 0 0 1 .768 0l52.233 30.184a48.6 48.6 0 0 1-7.316 87.635v-61.391a8.54 8.54 0 0 0-4.4-7.213m21.742-32.69l-1.535-.922l-51.619-30.081a8.39 8.39 0 0 0-8.492 0L99.98 99.808V74.587a.72.72 0 0 1 .307-.665l52.233-30.133a48.652 48.652 0 0 1 72.236 50.391zM88.061 139.097l-21.845-12.585a.87.87 0 0 1-.41-.614V65.685a48.652 48.652 0 0 1 79.757-37.346l-1.535.87l-51.67 29.825a8.6 8.6 0 0 0-4.246 7.367zm11.868-25.58L128.067 97.3l28.188 16.218v32.434l-28.086 16.218l-28.188-16.218z"></path></svg>ChatGPT</span><span class="lg"><svg viewBox="0 0 256 292" aria-hidden="true"><path fill="#26251e" d="M250.894 69.075L134.06 1.622a12.14 12.14 0 0 0-12.133 0L5.101 69.075A10.2 10.2 0 0 0 0 77.911v136.02a10.21 10.21 0 0 0 5.1 8.835l116.834 67.453a12.14 12.14 0 0 0 12.132 0L250.9 222.766a10.2 10.2 0 0 0 5.1-8.836V77.911a10.21 10.21 0 0 0-5.1-8.836zm-7.34 14.288L130.77 278.712c-.763 1.316-2.775.778-2.775-.746V150.053a7.17 7.17 0 0 0-3.582-6.203L13.64 79.897c-1.317-.763-.779-2.776.746-2.776h225.57c3.203 0 5.205 3.472 3.603 6.248h-.005z"></path></svg>Cursor</span><span class="lg more">MCP를 지원하는 다른 도구</span></div>
        <div class="ctabs" role="tablist" aria-label="AI로 보내는 방법">
          <button type="button" role="tab" id="ft-ai" aria-selected="true" aria-controls="fp-ai">AI에게 부탁</button>
          <button type="button" role="tab" id="ft-code" aria-selected="false" aria-controls="fp-code" tabindex="-1">쓰는 도구</button>
        </div>
        <div class="code prompt" id="fp-ai" role="tabpanel" aria-labelledby="ft-ai">
          <button type="button" class="copy">복사</button>
          <span class="ln">quiry 발송으로 <span class="s">11회차 미리 신청</span> 태그 고객에게 <span class="s">얼리버드</span> 광고 메일을 써 줘. <span class="s">jiwon@proofer.tech</span> 로 시험 메일부터 보내고, 내가 괜찮다고 하면 <span class="s">12월 15일 오전 8시</span>에 예약해 줘.</span>
        </div>
        <div class="code" id="fp-code" role="tabpanel" aria-labelledby="ft-code" hidden="">
          <button type="button" class="copy">복사</button>
          <span class="ln"><span class="k">// 쓰고 고치기 (send.write)</span></span>
<span class="ln">create_send  update_send  send_test</span>
          <span class="ln"><span class="k">// 보내기와 예약 (send.deliver)</span></span>
<span class="ln">schedule_send  cancel_send</span>
          <span class="ln"><span class="k">// 보기 (send.read)</span></span>
<span class="ln">list_sends  get_send_report</span>
          <span class="ln"><span class="k">// 도메인과 동의</span></span>
<span class="ln">add_send_domain  check_send_domain  get_consent_status</span>
        </div>
      </div>
      <div class="site aichat" aria-label="AI 도구에 광고 메일을 부탁하자 초안을 만들고 시험 메일을 보낸 뒤, 받는 사람 수와 빠진 사람을 알리고 예약하는 대화">
        <div class="sm-chat">
          <p class="u sm-li">11회차 미리 신청한 고객에게 얼리버드 광고 메일 써서 나한테 먼저 보내 줘.</p>
          <div class="a sm-li"><span class="tool"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg>create_send</span><span class="tool"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg>send_test</span><p>초안을 만들고 jiwon@proofer.tech 로 시험 메일을 보냈어요. 받는 사람은 148명이고, 광고 동의가 없거나 수신을 거부한 64명은 빠졌어요. 예약할까요?</p></div>
          <p class="u sm-li">응, 월요일 아침 8시에 예약해 줘.</p>
          <div class="a sm-li"><span class="tool"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg>schedule_send</span><p>12월 15일 (월) 08:00에 148명에게 보내도록 예약했어요.</p></div>
        </div>
      </div>
    </div>
  </section>
`;
