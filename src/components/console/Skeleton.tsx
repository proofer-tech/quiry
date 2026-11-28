import type { CSSProperties, ReactNode } from "react";

// 불러오는 구간 스켈레톤(보드 Skeleton*). 300ms 안에 끝나면 보이지 않도록 .q-skw 가 늦게 나타난다.
type P = { w?: number | string; h?: number; c?: boolean; t?: boolean; r?: string; style?: CSSProperties };
export function Sk({ w, h, c, t, r, style }: P) {
  return <span className={`q-sk${c ? " c" : ""}${t ? " t" : ""}`} style={{ width: w, height: h, borderRadius: r, ...style }} />;
}
const Row = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <span className="q-sk-row" style={style}>{children}</span>;
const Col = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <span className="q-sk-col" style={style}>{children}</span>;
const Status = ({ children }: { children: string }) => <span className="sr-only" role="status">{children}</span>;
export const Late = ({ children }: { children: ReactNode }) => <div className="q-skw">{children}</div>;

const W = [[64, 92, 58], [52, 86, 40], [72, 95, 66], [56, 80, 50], [60, 90, 62], [48, 84, 44]];
export function InboxListSkeleton() {
  return (
    <div className="q-list-body" aria-busy="true">
      <Status>문의 목록을 불러오는 중</Status>
      {W.map(([a, b, c], i) => (
        <div key={i} className="q-item" aria-hidden="true">
          <Sk c w={36} h={36} />
          <Col style={{ gap: 8 }}>
            <Row><Sk w={a} h={12} /><Sk t w={72} /><span style={{ flex: 1 }} /><Sk t w={40} /></Row>
            <Sk w={`${b}%`} /><Sk w={`${c}%`} />
          </Col>
        </div>
      ))}
    </div>
  );
}
export function ConversationSkeleton() {
  const Msg = ({ me, name, bubbles, av = true }: { me?: boolean; name: number; bubbles: number[]; av?: boolean }) => (
    <div className={`q-msg${me ? " me" : ""}`} aria-hidden="true">
      {!me && av && <Sk c w={28} h={28} />}
      <div className="q-msg-body" style={{ gap: 6, alignItems: me ? "flex-end" : undefined }}>
        <Sk t w={name} />
        <div className="q-bubbles" style={{ gap: 4, display: "flex", flexDirection: "column", alignItems: me ? "flex-end" : "flex-start" }}>
          {bubbles.map((w, i) => <Sk key={i} w={w} h={40} r={me ? "16px 4px 16px 16px" : "4px 16px 16px 16px"} />)}
        </div>
      </div>
    </div>
  );
  return (
    <section className="q-conv" aria-label="문의">
      <header className="q-conv-head" aria-hidden="true"><Sk w={88} h={20} /><Sk w={84} h={22} /></header>
      <div className="q-thread" aria-busy="true">
        <Status>대화를 불러오는 중</Status>
        <div className="q-marker sep" aria-hidden="true"><Sk t w={112} style={{ display: "inline-block" }} /></div>
        <Msg name={140} bubbles={[360, 240]} />
        <Msg me name={96} bubbles={[300]} />
        <Msg name={140} bubbles={[280]} />
        <Msg me name={96} bubbles={[220, 160]} />
      </div>
      <div className="q-compose-wrap">
        <div className="q-compose">
          <div className="q-tabs" role="tablist" aria-label="작성 대상">
            <button type="button" role="tab" className="q-tab" aria-selected="true" disabled>고객에게 답장</button>
            <button type="button" role="tab" className="q-tab" aria-selected="false" disabled>내부 메모</button>
          </div>
          <textarea rows={2} placeholder="답장" aria-label="답장" disabled />
          <div className="q-compose-foot">
            <span className="hint"><kbd className="q-kbd">Enter</kbd> 보내기 · <kbd className="q-kbd">Shift</kbd>+<kbd className="q-kbd">Enter</kbd> 줄바꿈 · <kbd className="q-kbd">Tab</kbd> 답장/메모 바꾸기</span>
            <button type="button" className="q-btn" disabled>보내기</button>
          </div>
        </div>
      </div>
    </section>
  );
}
export function ContactPanelSkeleton() {
  const Kvs = ({ ws }: { ws: number[] }) => (
    <Col style={{ gap: 0, flex: "none" }}>
      {ws.map((w, i) => <div key={i} className="q-kv" aria-hidden="true"><Sk t w={48} /><Sk w={w} /></div>)}
    </Col>
  );
  return (
    <aside className="q-panel" aria-label="고객 정보" aria-busy="true">
      <Status>고객 정보를 불러오는 중</Status>
      <div className="q-panel-head" aria-hidden="true"><Sk c w={48} h={48} /><Col><Sk w={80} h={14} /><Sk t w={128} /></Col></div>
      <div aria-hidden="true" style={{ margin: "20px 0 10px" }}><Sk t w={44} /></div>
      <Kvs ws={[140, 96, 72]} />
      <div aria-hidden="true" style={{ margin: "24px 0 10px" }}><Sk t w={44} /></div>
      <Kvs ws={[104, 88, 132, 64]} />
    </aside>
  );
}

// 받은 문의 전체(필터 열은 이름만 그대로 두고 건수는 비운다)
export function InboxSkeleton({ filters }: { filters: string[] }) {
  return (
    <Late>
      <div className="q-inbox">
        <div className="q-card main">
          <aside className="q-side" aria-label="문의 필터">
            <h1>받은 문의</h1>
            <div className="q-side-group">{filters.map((l, i) => <span key={l} className="q-nav-item" aria-current={i === 0 ? "page" : undefined}><span>{l}</span></span>)}</div>
          </aside>
          <section className="q-list" aria-label="문의 목록">
            <div className="q-list-head">
              <nav className="q-tabs fill" aria-label="상태"><span className="q-tab" aria-current="page">진행 중</span><span className="q-tab">보류</span><span className="q-tab">종료</span></nav>
              <label className="q-search"><span className="sr-only">검색</span><input placeholder="이름, 이메일, 내용 검색" disabled /></label>
            </div>
            <InboxListSkeleton />
          </section>
          <ConversationSkeleton />
        </div>
        <div className="q-card q-panel-card"><ContactPanelSkeleton /></div>
      </div>
    </Late>
  );
}

// 고객 목록 표 몸통 8줄
export function ContactsBodySkeleton() {
  const W = [[56, 120], [72, 96], [48, 140], [64, 88], [60, 112], [52, 100], [68, 128], [56, 92]];
  return (
    <Late>
      <div className="q-res-body" aria-busy="true">
        <Status>고객 목록을 불러오는 중</Status>
        <table className="q-table q-crm-table">
          <thead><tr><th>고객</th><th>사이트</th><th>문의</th><th>최근 문의</th><th>최근 접속</th><th>처음 방문</th><th>유입</th></tr></thead>
          <tbody>
            {W.map(([a, b], i) => (
              <tr key={i} aria-hidden="true">
                <td><div className="q-who"><Sk c w={32} h={32} /><Col style={{ gap: 6 }}><Sk w={a} /><Sk t w={b} /></Col></div></td>
                <td><Sk c w={16} h={16} /></td><td><Sk w={64} h={22} /></td><td><Sk w={56} /></td><td><Sk w={56} /></td><td><Sk w={56} /></td><td><Sk w={32} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Late>
  );
}

// 고객 상세(뒤로 가기와 탭 이름은 그대로)
export function ContactDetailSkeleton({ ws }: { ws: string }) {
  const Tile = ({ a }: { a: number }) => <div className="q-kpi" aria-hidden="true"><Sk t w={40} /><Sk w={a} h={20} /><Sk t w={96} /></div>;
  const Conv = ({ a }: { a: number }) => (
    <div className="q-citem" aria-hidden="true"><Sk c w={8} h={8} style={{ marginTop: 6 }} /><Col><Row><Sk w={a} /><span style={{ flex: 1 }} /><Sk t w={36} /></Row><Sk w="70%" /><Sk t w={120} /></Col></div>
  );
  return (
    <Late>
      <div className="q-card q-shell q-cdetail">
        <header className="q-cd-top">
          <a href={`/console/${ws}/contacts`} className="q-btn ghost icon" aria-label="고객 목록">&lsaquo;</a>
          <span className="q-muted">고객</span><span className="q-muted" aria-hidden="true">/</span><Sk w={88} h={20} />
        </header>
        <div className="q-cd-body">
          <aside className="q-cd-side" aria-label="고객 정보" aria-busy="true">
            <Status>고객 정보를 불러오는 중</Status>
            <div className="q-cd-prof" aria-hidden="true">
              <Sk c w={56} h={56} /><Col style={{ gap: 8, flex: "none" }}><Sk w={88} h={16} /><Sk t w={168} /></Col>
              <Row><Sk w={40} h={22} /><Sk w={88} h={22} /></Row>
            </div>
            <Col style={{ gap: 0, flex: "none", marginTop: 16 }}>
              {[96, 120, 88, 72, 80, 104, 136].map((w, i) => <Row key={i} style={{ gap: 10, minHeight: 32 }}><Sk w={16} h={16} r="4px" /><Sk t w={52} /><span style={{ flex: 1 }} /><Sk w={w} /></Row>)}
            </Col>
          </aside>
          <section className="q-cd-main" aria-label="고객 기록">
            <nav className="q-tabs q-cd-tabs" aria-label="보기"><span className="q-tab" aria-current="page">개요</span><span className="q-tab">문의</span><span className="q-tab">활동</span></nav>
            <div className="q-cd-pane" aria-busy="true">
              <Status>고객 기록을 불러오는 중</Status>
              <div className="q-kpis"><Tile a={48} /><Tile a={88} /><Tile a={56} /><Tile a={40} /></div>
              <div className="q-cd-two">
                <div><div className="q-cd-h2" aria-hidden="true"><Sk t w={40} /></div><div className="q-clist"><Conv a={200} /><Conv a={160} /><Conv a={180} /></div></div>
                <div>
                  <div className="q-cd-h2" aria-hidden="true"><Sk t w={56} /></div>
                  <div className="q-feed">
                    {[80, 64, 72, 56].map((w, i) => <Row key={i} style={{ gap: 10, padding: "8px 0" }}><Sk c w={24} h={24} /><Col style={{ gap: 6 }}><Sk w={`${w}%`} /><Sk t w={64} /></Col></Row>)}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </Late>
  );
}

// 설정 공통(메뉴는 layout 이 그대로 그린다)
export function SettingsSkeleton() {
  return (
    <Late>
      <div aria-busy="true">
        <Status>불러오는 중</Status>
        <div aria-hidden="true" style={{ marginBottom: 28 }}><Sk w={96} h={24} /></div>
        <div aria-hidden="true">
          <Sk w={72} h={14} />
          {[[64, 400], [64, 320], [64, 240]].map(([a, b], i) => <div key={i} style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 8 }}><Sk t w={a} /><Sk w={`min(${b}px,100%)`} h={40} r="8px" /></div>)}
        </div>
        <div aria-hidden="true" style={{ marginTop: 36 }}>
          <Sk w={88} h={14} />
          {[0, 1, 2].map((i) => <Row key={i} style={{ minHeight: 52, gap: 16, borderTop: "1px solid var(--q-line)" }}><Sk w={140} /><span style={{ flex: 1 }} /><Sk w={96} /><Sk w={36} /></Row>)}
        </div>
      </div>
    </Late>
  );
}
