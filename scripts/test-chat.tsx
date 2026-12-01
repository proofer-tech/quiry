// 채팅 공통 모듈 검증: 보내기 줄(순서, 0.3초 문구, 실패, 같은 key 다시 보내기, 10초 실패), 입력 중 보내기(3초 간격, 비우면 stop), 받기(6초 만료)
// 실행: JSDOM_DIR=<jsdom 을 npm i 한 폴더> npx -y tsx scripts/test-chat.tsx (jsdom 은 프로젝트 의존성이 아니다)
import { createRequire } from "node:module";
const { JSDOM } = createRequire(`${process.env.JSDOM_DIR}/package.json`)("jsdom");
const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, CustomEvent: dom.window.CustomEvent });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { act } = React;
const C = await import("../src/lib/chat/chat");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let fail = 0;
const ok = (c: boolean, m: string) => { console.log(`${c ? "PASS" : "FAIL"} ${m}`); if (!c) fail++; };
const mount = (el: React.ReactElement) => { const root = createRoot(document.getElementById("r")!); act(() => root.render(el)); return root; };

// 1) 보내기 줄
const calls: string[] = []; let api: ReturnType<typeof C.useSendQueue<null>>; let mode: "ok" | "slow" | "err" | "hang" = "ok";
function Q() {
  api = C.useSendQueue<null>(async (it) => {
    calls.push(it.key);
    if (mode === "slow") await sleep(400);
    if (mode === "err") throw new Error("x");
    if (mode === "hang") await sleep(20000);
    return { message_id: `m-${it.key}` };
  }, []);
  return null;
}
const root = mount(React.createElement(Q));
await act(async () => { api.enqueue("a", null); api.enqueue("b", null); api.enqueue("c", null); await sleep(20); });
ok(calls.length === 3 && api.items.every((i) => i.status === "confirmed"), "연달아 3개를 입력 잠금 없이 줄 세워 보낸다");
ok(api.items.map((i) => i.text).join("") === "abc" && calls.join() === api.items.map((i) => i.key).join(), "화면 순서와 보낸 순서가 같다");
mode = "slow";
await act(async () => { api.enqueue("s", null); await sleep(150); });
ok(api.items.at(-1)!.slow === false, "0.3초 전에는 보내는 중 문구가 없다");
await act(async () => { await sleep(200); });
ok(api.items.at(-1)!.slow === true && api.items.at(-1)!.status === "sending", "0.3초가 넘으면 보내는 중");
await act(async () => { await sleep(200); });
ok(api.items.at(-1)!.status === "confirmed" && !api.items.at(-1)!.slow, "확정되면 문구가 사라진다");
mode = "err";
await act(async () => { api.enqueue("e1", null); api.enqueue("e2", null); await sleep(20); });
const [e1, e2] = api.items.slice(-2);
ok(e1.status === "failed" && e2.status === "failed", "오류면 실패, 뒤에 줄 선 것도 순서를 지키려고 실패");
const before = calls.length; mode = "ok";
await act(async () => { api.retry(e1.key); await sleep(20); });
ok(calls.slice(before).join() === `${e1.key},${e2.key}`, "다시 보내기는 같은 key 로 차례로 보낸다");
ok(api.keyFor({ id: `m-${e1.key}` }) === e1.key && api.keyFor({ id: "z", client_key: "k" }) === "k", "서버 메시지를 같은 key 로 맞춘다");
act(() => root.unmount());

// 2) 10초 실패
mode = "hang";
const root2 = mount(React.createElement(Q));
await act(async () => { api.enqueue("h", null); await sleep(10200); });
ok(api.items[0].status === "failed", "10초 안에 확정이 없으면 보내지 못함");
act(() => root2.unmount());

// 3) 서버 목록에 들어오면 사라진다
let srv: { id: string; client_key?: string }[] = []; let api3: ReturnType<typeof C.useSendQueue<null>>;
function Q3() { api3 = C.useSendQueue<null>(async () => ({ message_id: "M1" }), srv); return null; }
const root3 = mount(React.createElement(Q3));
await act(async () => { api3.enqueue("x", null); await sleep(10); });
ok(api3.items.length === 1, "확정 뒤에도 서버 목록에 오기 전까지 말풍선이 남는다");
srv = [{ id: "M1" }];
act(() => root3.render(React.createElement(Q3)));
ok(api3.items.length === 0, "서버 메시지가 오면 그 자리에서 바뀐다(사라진다)");
act(() => root3.unmount());

// 4) 입력 중 보내기
const posts: boolean[] = []; let ts: ReturnType<typeof C.useTypingSender>; let enabled = true;
function T() { ts = C.useTypingSender((on) => posts.push(on), enabled); return null; }
const root4 = mount(React.createElement(T));
act(() => { ts.input("a"); ts.input("ab"); ts.input("abc"); });
ok(posts.join() === "true", "연속 입력도 신호는 한 번(3초에 한 번까지)");
act(() => ts.input(""));
ok(posts.join() === "true,false", "입력창을 비우면 바로 stop");
act(() => { ts.input("x"); ts.stop(); });
ok(posts.join() === "true,false,true,false", "보내면 바로 stop");
act(() => ts.input("y"));
enabled = false; act(() => root4.render(React.createElement(T)));
ok(posts.at(-1) === false && posts.length === 6, "내부 메모 탭이면 stop 하고 이후 신호가 없다");
act(() => ts.input("z"));
ok(posts.length === 6, "내부 메모 입력은 신호를 보내지 않는다");
act(() => root4.unmount());

// 5) 입력 중 받기
let peers: C.TypingEvent[] = [];
function P() { peers = C.useTypingPeers((e) => e.conversation_id === "c1"); return null; }
const root5 = mount(React.createElement(P));
act(() => { C.emitTyping({ conversation_id: "c2", who: "contact", on: true }); });
ok(peers.length === 0, "다른 대화의 신호는 무시");
act(() => { C.emitTyping({ conversation_id: "c1", who: "contact", on: true }); });
ok(peers.length === 1, "신호를 받으면 표시");
await act(async () => { await sleep(5000); C.emitTyping({ conversation_id: "c1", who: "contact", on: true }); await sleep(2000); });
ok(peers.length === 1, "신호가 이어지면 6초가 지나도 유지");
await act(async () => { await sleep(3500); });
ok(peers.length === 1, "마지막 신호 5.5초 뒤까지 유지");
await act(async () => { await sleep(1000); });
ok(peers.length === 0, "6초 동안 신호가 없으면 꺼진다");
act(() => { C.emitTyping({ conversation_id: "c1", who: "contact", on: true }); C.emitTyping({ conversation_id: "c1", who: "contact", on: false }); });
ok(peers.length === 0, "stop 신호는 바로 끈다");
act(() => root5.unmount());
console.log(fail ? `${fail} 실패` : "모두 통과");
process.exit(fail ? 1 : 0);
