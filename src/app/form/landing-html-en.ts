// form 랜딩 영어판 본문. 한국어판(landing-html.ts)과 같은 장 구성이고, 영어 문구가 이미 들어 있는 마크업이다.
// 한국어 문구를 바꾸면 이 파일의 같은 자리도 같이 바꾼다(용어는 사전과 맞춘다: Inbox, customer record, survey, form).
export const FORM_LANDING_HTML_EN = `
  <header class="hd">
    <div class="wrap">
      <a class="wm" href="#" aria-label="quiry form"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 20 932 370"><path d="M150,140 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V300 C150,340 192,340 192,310 C192,290 174,272 152,264 C182,256 210,210 222,142" fill="none" stroke="#344FE0" stroke-width="24" stroke-linecap="butt" stroke-linejoin="round"/><circle cx="150" cy="140" r="12.0" fill="#344FE0"/><path d="M222,142 V228 A32,32 0 0 0 286,228 V142 V234 A26,26 0 0 0 338,234 V152 C338,128 312,112 312,88 C312,54 364,54 364,88 C364,112 338,128 338,152 V234 A26,26 0 0 0 390,234 V188 C390,154 416,138 442,146 C462,153 456,184 472,184 C484,184 488,162 490,142 V228 A32,32 0 0 0 554,228 V142 V326 C554,372 512,378 490,354" fill="none" stroke="#5B6172" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(646 284) scale(0.58) translate(0 -260)"><path d="M70,84 C62,60 26,58 26,96 V260 M0,152 H58 C80,152 92,158 100,170 M158,142 A58,58 0 1 0 158.1,142 M240,260 V190 C240,158 262,142 292,146 M318,260 V176 A30,30 0 0 1 378,176 V260 M378,176 A30,30 0 0 1 438,176 V260" fill="none" stroke="#0E7581" stroke-width="31" stroke-linecap="round" stroke-linejoin="round"/></g></svg></a>
      <nav aria-label="Main menu">
        <a href="#how">Answers as chats</a>
        <a href="#ai">Add it with AI</a>
        <a href="#pricing">Pricing</a>
        <a href="#faq">FAQ</a>
      </nav>
      <span class="sp"></span>
      <div class="acts">
        <a class="btn sm ghost" href="/login">Log in</a>
        <a class="btn sm" href="/login">Start for free</a>
      </div>
    </div>
  </header>

  <svg class="lead-thread" aria-hidden="true"><path/></svg>
  <svg class="bow" viewBox="-52 -40 104 96" aria-hidden="true"><path d="M0 0 C-10 -22 -46 -26 -44 -4 C-42 14 -16 10 0 0"/><path d="M0 0 C10 -22 46 -26 44 -4 C42 14 16 10 0 0"/><path d="M-2 2 C-8 18 -18 34 -28 48"/><path d="M2 2 C8 18 18 34 28 48"/><circle cx="0" cy="0" r="6"/></svg>
  <section class="hero" aria-labelledby="hero-t">
    <div class="deco" aria-hidden="true">
      <span class="stk" style="--bg:var(--c-teal);--r:-6deg;left:132px;top:104px;width:112px"><img src="/avatars/seal.webp" alt=""></span>
      <div class="pair me" style="left:56px;top:372px"><p class="bub me"><span class="who">Seoyeon Kim · 1:52 PM</span>I just filled in the quote request survey</p><span class="stk" style="--bg:var(--c-orange);--r:6deg"><img src="/avatars/fox.webp" alt=""></span></div>
      <span class="stk" style="--bg:var(--c-yellow);--r:6deg;right:150px;top:96px;width:96px"><img src="/avatars/panda.webp" alt=""></span>
      <div class="pair team" style="right:56px;top:372px"><span class="stk" style="--bg:var(--c-sky);--r:-4deg"><img src="/avatars/otter.webp" alt=""></span><p class="bub team"><span class="who">Jiwon Lee · 2:14 PM</span>I will put a quote together from what you sent.</p></div>
    </div>
    <div class="wrap txt">
      <h1 id="hero-t"><span class="ln"><span class="li">Answers pile up,</span></span><span class="ln"><span class="li hl">but replies run late?<svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 C18 2 34 9 52 5 S84 2 100 5"></path></svg><b aria-hidden="true"></b></span></span></h1>
      <p class="lead">Reply right where the survey comes in.<br>A chat with the customer who answered opens in Inbox.</p>
      <div class="cta">
        <a class="btn" href="/login">Start for free</a>
        <a class="btn line" href="#how">See an example survey</a>
      </div>
    </div>
    <div class="wrap">
      <figure class="tile" aria-label="A customer's answers to the Quote request survey arriving in quiry Inbox as a chat">
        <div class="fcard" style="left:96px;top:64px;width:420px">
          <h4>Quote request</h4>
          <p class="d">Leave your details and we will reply within a day.</p>
          <label class="fq"><span>Name <i>*</i></span><span class="fin" data-type="Seoyeon Kim">Seoyeon Kim</span></label>
          <label class="fq"><span>Email <i>*</i></span><span class="fin pre dm-pre">seoyeon@hanbit.kr<span class="tg">Filled in by the site</span></span></label>
          <div class="fq"><span>What you need</span><div class="chips"><span class="on dm-pick">Recruiting</span><span>Reference checks</span><span>Other</span></div></div>
          <label class="fq"><span>Tell us about your situation</span><span class="fin ta" data-type="Two developers, starting the second week of December.">Two developers, starting the second week of December.</span></label>
          <span class="fsend dm-send">Send</span>
          <span class="fby"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h4"/></svg><span>Made with <b>quiry</b> Forms</span></span>
        </div>
        <svg class="dm-line" style="position:absolute;left:520px;top:318px;width:140px;height:80px;overflow:visible" viewBox="0 0 140 80" aria-hidden="true"><path d="M0 60 C50 70 80 10 136 16" fill="none" stroke="#0E7581" stroke-width="4" stroke-linecap="round"></path><circle cx="136" cy="16" r="7" fill="#0E7581"></circle></svg>
        <div class="ibox dm-box" style="left:668px;top:110px;width:500px">
          <div class="ih"><h5>Seoyeon Kim</h5><span class="svc">quiry.me Inbox</span></div>
          <div class="ib">
            <span class="sep from">Today</span>
            <div class="msg ans"><img src="/avatars/fox.webp" alt="" style="background:#FCE7A1"><div class="mb"><div class="meta"><b>Seoyeon Kim</b><span>1:52 PM · hanbit.kr</span></div>
              <section class="fc" aria-label="Submitted survey, Quote request"><header class="fc-h"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg><span>Inquiry from the <b>Quote request</b> survey</span></header><dl><dt>Name</dt><dd>Seoyeon Kim</dd><dt>Email</dt><dd>seoyeon@hanbit.kr</dd><dt>What you need</dt><dd>Recruiting</dd><dt>Situation</dt><dd>Two developers, starting the second week of December.</dd></dl><footer class="fc-f"><span>4 of 4 questions</span><a href="#how">View all responses<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></a></footer></section></div></div>
            <div class="typing" aria-hidden="true"><span></span><span></span><span></span></div>
            <div class="rep"><div class="msg me"><div class="mb"><div class="meta"><b>Jiwon Lee</b><span>2:14 PM</span></div><div class="qbub">I will put a quote together from what you sent and email it by tomorrow morning.</div></div></div><p class="note">Email notification sent to the customer · 2:14 PM</p></div>
          </div>
        </div>
        <button type="button" class="replay"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>Replay</button>
      </figure>
    </div>
  </section>

  <section class="sec" id="how" aria-labelledby="how-t">
    <div class="wrap">
      <div class="head"><h2 id="how-t">When a survey<br>gets an answer</h2></div>
      <div class="scenes">
        <svg class="thread" viewBox="0 0 1200 1680" preserveAspectRatio="none" aria-hidden="true">
          <path d="M880 480 C880 560 320 520 320 600 L320 1080 C320 1160 880 1120 880 1200"></path>
          <circle cx="880" cy="480" r="7"></circle><circle cx="320" cy="600" r="7"></circle><circle cx="320" cy="1080" r="7"></circle><circle cx="880" cy="1200" r="7"></circle>
        </svg>

        <div class="scene">
          <div class="st">
            <span class="when"><b>1</b>Who sent it</span>
            <h3>Check who sent it<br>first</h3>
            <p>quiry looks up the customer by member ID or verified contact and adds the answers to their record. The training schedule inquiry from November shows up too, so you reply knowing the background.</p>
          </div>
          <div class="pic" style="--bg:var(--c-yellow)">
            <div class="hcard" style="left:80px;top:60px;width:480px">
              <div class="hh"><img src="/avatars/fox.webp" alt="" style="background:var(--c-orange)"><div><b>Seoyeon Kim</b><span>Brightlab · Member ID verified</span></div></div>
<div class="feed">
                <div class="day">Today</div>
                <div class="ev"><span class="dot f"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></span><p>Submitted the 'Quote request' survey <em>New chat started</em> <span class="who">· Customer</span></p><time>13:52</time></div>
                <div class="ev"><span class="dot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></span><p>Merged into an existing customer by member ID <span class="who">· Automatic</span></p><time>13:52</time></div>
                <div class="day">Nov 12</div>
                <div class="ev"><span class="dot g"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></span><p>Inquiry closed <em>Training schedule inquiry</em> <span class="who">· Jiwon Lee</span></p><time>14:02</time></div>
                <div class="day">Oct 30</div>
                <div class="ev"><span class="dot f"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></span><p>Submitted the 'Newsletter signup' survey <span class="who">· Customer</span></p><time>09:10</time></div>
              </div>
            </div>
            <span class="stk" style="--bg:var(--c-sky);--r:-8deg;left:36px;top:32px" aria-hidden="true"><img src="/avatars/otter.webp" alt=""></span>
          </div>
        </div>

        <div class="scene rev">
          <div class="st">
            <span class="when"><b>2</b>Get it as a chat</span>
            <h3>Write your reply<br>under the answers</h3>
            <p>Answers arrive in Inbox as a chat, and your team gets a new inquiry notification. When you reply, the customer gets an email and comes back to the same chat through its link.</p>
          </div>
          <div class="pic" style="--bg:var(--c-pink)">
            <div class="ibox" style="left:90px;top:56px;width:460px">
              <div class="ih"><h5>Doyoon Park</h5><span class="chip">Email not verified</span></div>
              <div class="ib">
                <span class="sep from">Today</span>
                <div class="msg ans"><img src="/avatars/rabbit.webp" alt="" style="background:var(--c-pink)"><div class="mb"><div class="meta"><b>Doyoon Park</b><span>10:12 AM · proofer.tech</span></div>
                  <section class="fc" aria-label="Submitted survey, General inquiry"><header class="fc-h"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg><span>Inquiry from the <b>General inquiry</b> survey</span></header><dl><dt>Company</dt><dd>Box Studio</dd><dt>Message</dt><dd>Can you issue a tax invoice?</dd></dl><footer class="fc-f"><span>2 of 5 questions</span><a href="#how">View all responses<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></a></footer></section></div></div>
                <div class="rep"><div class="msg me"><div class="mb"><div class="meta"><b>Jiwon Lee</b><span>10:15 AM</span></div><div class="qbub">Yes, we issue it as soon as you pay.</div></div></div><p class="note">Email notification sent to the customer · 10:15 AM</p></div>
              </div>
            </div>
            <span class="stk" style="--bg:var(--c-orange);--r:9deg;right:36px;top:32px" aria-hidden="true"><img src="/avatars/fox.webp" alt=""></span>
          </div>
        </div>

        <div class="scene">
          <div class="st">
            <span class="when"><b>3</b>Collect in a table</span>
            <h3>See collected answers<br>in a table and download them as CSV</h3>
            <p>Each question key becomes a column name. Click a row to open the chat with that customer.</p>
          </div>
          <div class="pic" style="--bg:var(--c-sky)">
            <div class="tbl" style="left:40px;top:72px;width:560px">
              <div class="th"><b>General inquiry</b><span class="n">128 responses</span><span class="csv"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4"></path><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"></path></svg>CSV</span></div>
              <table>
                <thead><tr><th>name</th><th>email</th><th>company</th><th>Submitted</th><th></th></tr></thead>
                <tbody>
                  <tr class="new"><td>Seoyeon Kim</td><td>seoyeon@hanbit.kr</td><td>Hanbit</td><td>Just now</td><td class="go">Chat</td></tr>
                  <tr><td>Doyoon Park</td><td>doyoon@park.studio</td><td>Box Studio</td><td>3 min ago</td><td class="go">Chat</td></tr>
                  <tr><td>Yuna Choi</td><td>yuna@moa.co</td><td>Moa</td><td>Yesterday</td><td class="go">Chat</td></tr>
                  <tr><td>Haram Jung</td><td>haram@ddd.kr</td><td>DDD</td><td>Dec 1</td><td class="go">Chat</td></tr>
                  <tr><td>Sejin Oh</td><td>sejin@luma.io</td><td>Luma</td><td>Nov 30</td><td class="go">Chat</td></tr>
                </tbody>
              </table>
            </div>
            <span class="stk" style="--bg:var(--c-blue);--r:-6deg;left:18px;bottom:28px" aria-hidden="true"><img src="/avatars/penguin.webp" alt=""></span>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="moments" id="open" aria-label="When responses came in by sheet and email">
    <span class="stk" style="--bg:var(--c-yellow);--r:-10deg;right:56px;top:20px;width:104px" aria-hidden="true"><img src="/avatars/panda.webp" alt=""></span>
    <span class="stk" style="--bg:var(--c-lime);--r:8deg;right:196px;bottom:72px;width:96px" aria-hidden="true"><img src="/avatars/deer.webp" alt=""></span>
    <div class="wrap">
      <span class="kick">When responses came in by sheet and email</span>
      <ul>
        <li><span class="big">Answers that only piled up in a sheet</span><span class="note">You had to search the sheet to find who sent them.</span></li>
        <li><span class="big">Replies written in a separate mail window</span><span class="note">You copied the answers into an email.</span></li>
        <li><span class="big">Visitors who left your site</span><span class="note">They filled in the survey at another address and never came back.</span></li>
        <li><span class="big">Asking members for their email again</span><span class="note">Even with member info on file, customers typed it in again.</span></li>
      </ul>
      <p class="end">Collect surveys inside your site</p>
    </div>
  </section>

  <section class="sec fill" id="ai" aria-labelledby="fill-t">
    <div class="wrap grid">
      <div class="txt">
        <span class="kick">Add it with a coding AI</span>
        <h2 id="fill-t">Let a coding AI<br>do the install</h2>
        <p>If you built your site with Cursor, Claude Code, or Lovable, send the sentence below to your coding AI. Clicking the button opens the survey in a modal, with the logged-in member's email already filled in.</p>
        <div class="ctabs" role="tablist" aria-label="How to add it">
          <button type="button" role="tab" id="ft-ai" aria-selected="true" aria-controls="fp-ai">Ask the AI</button>
          <button type="button" role="tab" id="ft-code" aria-selected="false" aria-controls="fp-code" tabindex="-1">Use code</button>
        </div>
        <div class="code prompt" id="fp-ai" role="tabpanel" aria-labelledby="ft-ai">
          <button type="button" class="copy">Copy</button>
          <span class="ln"><span class="k">form.quiry.me/docs</span> and add the quiry survey module. When someone clicks the 'Plan consultation' button, open survey <span class="s">7Kp2xQ</span> in a modal. If the member is logged in, prefill their email, and pass the plan they were viewing as the hidden question <span class="s">plan</span>.</span>
        </div>
        <div class="code" id="fp-code" role="tabpanel" aria-labelledby="ft-code" hidden>
          <button type="button" class="copy">Copy</button>
          <span class="ln"><span class="k">&lt;!-- Add form to data-modules in your quiry install code --&gt;</span></span>
          <span class="ln">&lt;script src=<span class="s">"https://quiry.me/core.js"</span> data-workspace=<span class="s">"my-team"</span> data-modules=<span class="s">"form"</span> async&gt;&lt;/script&gt;</span>
          <span class="ln">&nbsp;</span>
          <span class="ln">Quiry.form.open(<span class="s">"7Kp2xQ"</span>, {</span>
          <span class="ln">  mode: <span class="s">"modal"</span>,</span>
          <span class="ln">  values: {</span>
          <span class="ln">    email: user.email,</span>
          <span class="ln">    plan: <span class="s">"partner"</span>  <span class="k">// hidden question</span></span>
          <span class="ln">  }</span>
          <span class="ln">});</span>
        </div>
      </div>
      <div class="site" aria-label="A survey opened as a modal over a site, with the email already filled in">
        <div class="page" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <div class="scrim" aria-hidden="true"></div>
        <div class="fcard" style="left:90px;top:48px;width:380px">
          <h4>Plan consultation</h4>
          <label class="fq"><span>Name <i>*</i></span><span class="fin">Seoyeon Kim</span></label>
          <label class="fq"><span>Email <i>*</i></span><span class="fin pre fl-pre"><span class="v">seoyeon@hanbit.kr</span><span class="tg">Filled in by the site</span></span></label>
          <label class="fq"><span>Questions</span><span class="fin ta ph">Ask us anything</span></label>
          <span class="fsend">Send</span>
          <span class="fby"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h4"/></svg><span>Made with <b>quiry</b> Forms</span></span>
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
        <h2 id="price-t">Build a survey for free</h2>
        <p>Teams that already use the <a class="sib" href="https://quiry.me">quiry inquiry widget</a> on their site keep their current workspace and plan.</p>
      </div>
      <div class="plans">
        <div class="plan">
          <span class="stk" style="--bg:var(--c-sky);--r:-6deg" aria-hidden="true"><img src="/avatars/otter.webp" alt=""></span>
          <span class="nm">Free</span>
          <span class="pr">$0</span>
          <span class="for">For teams trying surveys for the first time</span>
          <ul>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>100,000 credits a month<small>Surveys only: 3,300 responses</small></span></li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>1 survey<small>The site default survey does not count toward the limit</small></span></li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Modal, layer, standalone address, and QR</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Continue chats in Inbox</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Response table and CSV download</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>quiry badge under the survey</li>
          </ul>
          <a class="btn" href="/login">Start with Free</a>
        </div>
        <div class="plan pro">
          <span class="nm">Business</span>
          <span class="pr">KRW 49,000<small>/month, excl. VAT</small></span>
          <span class="for">For teams that run many surveys</span>
          <ul>
            <li class="base"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Everything in Free</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg><span>1,000,000 credits a month, top up if you run short<small>Surveys only: 33,000 responses</small></span></li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>No survey limit, 100GB of attachments</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Turn off the quiry badge under the survey</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Consent result notices and 2-year reconfirmation emails</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Download all responses and original attachments at once</li>
          </ul>
          <a class="btn" href="https://quiry.me">Start Business</a>
        </div>
        <div class="plan ptn">
          <span class="nm">Partner</span>
          <span class="pr">Billed separately</span>
          <span class="for">Companies that need a contract and dedicated support</span>
          <ul>
            <li class="base"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Everything in Business</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Credits and workspaces as contracted</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Customer contact limit by agreement</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>Order-form contract, billing and settlement by agreement</li>
          </ul>
          <a class="btn" href="https://quiry.me">Contact us</a>
        </div>
      </div>
      <div class="crs">
        <h3 id="crs-t">How credits are used</h3>
        <ul><li>1 survey response<span class="ccc" role="img" aria-label="30 credits"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.8 9.2a4 4 0 1 0 0 5.6"/></svg><span>30</span></span></li><li>1 consent<span class="ccc" role="img" aria-label="1 credits"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.8 9.2a4 4 0 1 0 0 5.6"/></svg><span>1</span></span></li><li>1 email<span class="ccc" role="img" aria-label="10 credits"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.8 9.2a4 4 0 1 0 0 5.6"/></svg><span>10</span></span></li></ul>
        <p>API and MCP use no credits. When credits run out, new responses are still received but locked. Topping up or the 1st of next month releases them in the order they arrived.</p>
      </div>
    </div>
  </section>

  <section class="sec faq" id="faq" aria-labelledby="faq-t">
    <div class="wrap grid">
      <h2 id="faq-t">Questions<br>before you start</h2>
      <div>
        <details open=""><summary>What is different from Tally or Google Forms?</summary><p>With other tools, answers pile up in a sheet or an email and you follow up separately. With quiry Forms, every answer opens a chat in Inbox, so you reply right there, and the person who answered is linked to their quiry customer record. The trade-off: complex survey features such as payments, signatures, and conditional branching are not available yet.</p></details>
        <details><summary>Can I reply to customers who answered a survey?</summary><p>Yes. When you reply in Inbox, the customer gets a notification at the email they left and comes back to the same chat through its link.</p></details>
        <details><summary>Can I use it without the quiry inquiry widget?</summary><p>The standalone address and QR work without the widget. To show the survey as a modal or layer on your site, just add form to data-modules in your quiry install code. No extra script is needed. You can also add data-quiry-form to a button and it opens, so you do not need to know JavaScript.</p></details>
        <details><summary>Can I stop one person from answering more than once?</summary><p>Turn on contact verification and each contact can answer once. If they leave partway, opening the survey again with the same contact picks up where they stopped.</p></details>
        <details><summary>How do you block spam?</summary><p>With a hidden trap field and a limit on submissions. Customers never have to solve a CAPTCHA.</p></details>
        <details><summary>Can I move over from Tally or Google Forms?</summary><p>Yes. You rebuild the questions, and bring past responses over with their customers using Import on the Responses tab. For moving from Tally, see <a href="/tally" style="color:var(--p);text-decoration:underline;text-underline-offset:3px">Move from Tally</a>.</p></details>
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
    <h2 id="band-t">Reply on time<br>from the next answer</h2>
    <p>Build a survey and connect it to a button on your site. When an answer comes in, you can reply from Inbox.</p>
    <div class="cta">
      <a class="btn" href="/login">Start for free</a>
      <a class="btn line" href="https://quiry.me">Contact us</a>
    </div>
  </section>
`;
