// 구독 등록 시험: SDK 를 모킹해 두 번 불러도 Subscribe 가 한 번만 나간다.
// 실행: npx -y tsx scripts/test-sns-subscribe.ts
import { subscribe } from "./sns-subscribe";

const ep = "https://quiry.example/api/send/ses-webhook";
const subs: any[] = [];
let n = 0;
const send = async (c: any) => {
  const name = c.constructor.name;
  if (name === "ListSubscriptionsByTopicCommand") {
    // 두 쪽으로 나눠 페이지 순회도 확인한다
    return c.input.NextToken ? { Subscriptions: subs.slice(1) } : { Subscriptions: subs.slice(0, 1), NextToken: "p2" };
  }
  if (name === "SubscribeCommand") { n++; subs.push({ Endpoint: c.input.Endpoint }); return {}; }
  throw new Error(name);
};
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
(async () => {
  subs.push({ Endpoint: "https://other/x" });
  ok((await subscribe(send, "arn:t", ep)) === "subscribed" && n === 1, "없으면 Subscribe 한 번");
  ok((await subscribe(send, "arn:t", ep)) === "exists" && n === 1, "두 번째는 Subscribe 안 부름(둘째 페이지에서 발견)");
})();
