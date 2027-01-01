// 연동 화면의 문의 답장 주소: 워크스페이스 알림 메일 값만 보이고, 사이트별 차이와 빈 상태를 알린다.
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const req = require;
const stub = (id: string, exports: unknown) => { const f = req.resolve(id); req.cache[f] = { id: f, filename: f, loaded: true, exports, children: [], paths: [] } as never; };
let lang: "ko" | "en" = "ko", manage = true;
let ws: { mail_reply_to: string | null; send_sender: { reply_to: string } } = { mail_reply_to: null, send_sender: { reply_to: "send@x.co" } };
let sites: { overrides: string[] | null; mail_reply_to: string | null }[] = [];
const q = (data: () => unknown) => { const o: any = { select: () => o, eq: () => o, single: async () => ({ data: data() }), then: (f: (v: unknown) => unknown) => f({ data: data() }) }; return o; };
stub("server-only", {});
stub("../src/lib/db", { db: () => ({ from: (t: string) => q(() => (t === "widgets" ? sites : ws)) }), must: (r: { data: unknown }) => r.data });
stub("../src/lib/settings", { done: () => {}, settingsCtx: async () => ({ locale: lang, can: () => manage, workspace: { id: "w", settings: null } }) });
stub("../src/lib/settings/services", { setService: async () => false });
stub("../src/lib/console-title", { consoleTitle: () => () => ({}) });
stub("../src/lib/send-domains", { listDomains: async () => [] });
stub("../src/lib/send-data", { scheduledCount: async () => 0 });
const { default: Page } = require("../src/app/console/[ws]/settings/integrations/page") as typeof import("../src/app/console/[ws]/settings/integrations/page");
const render = async () => renderToStaticMarkup((await Page({ params: Promise.resolve({ ws: "a" }) })) as React.ReactElement);
const link = 'href="/console/a/settings/notifications"';
const T = {
  ko: { to: "문의 답장 받는 주소 ", none: "문의 답장 주소를 정하지 않았어요. 설정 &gt; 알림에서 정해요", bySite: "사이트마다 답장 주소가 다를 수 있어요" },
  en: { to: "Inquiry replies go to ", none: "No inquiry reply address yet. Set it in Settings &gt; Notifications", bySite: "The reply address can differ by site" },
};

async function main() {
  for (lang of ["ko", "en"] as const) {
    const x = T[lang];
    // 1. 두 값이 다르면 알림 메일 값만 보인다
    ws = { ...ws, mail_reply_to: "help@x.co" };
    sites = [{ overrides: [], mail_reply_to: "old@x.co" }, { overrides: ["mail"], mail_reply_to: "help@x.co" }, { overrides: null, mail_reply_to: null }];
    let h = await render();
    assert.ok(h.includes(`${x.to}help@x.co`) && !h.includes("send@x.co") && !h.includes("old@x.co"), "알림 메일 값만");
    assert.ok(!h.includes(x.bySite) && !h.includes(x.none), "같으면 안내 없음");
    assert.ok(h.includes(link) && h.includes('href="/console/a/settings/app/send/sender"'), "두 링크");
    // 2. 따로 저장한 사이트의 값이 다르거나 비어 있으면 알린다
    for (const v of ["other@x.co", null]) {
      sites = [{ overrides: ["mail"], mail_reply_to: v }];
      assert.ok((await render()).includes(x.bySite), `사이트별 안내(${v})`);
    }
    // 3. 기본값이 비어 있다
    ws = { ...ws, mail_reply_to: null };
    sites = [{ overrides: ["mail"], mail_reply_to: null }];
    h = await render();
    assert.ok(h.includes(x.none) && h.includes(link) && !h.includes(x.to) && !h.includes(x.bySite) && !h.includes("send@x.co"), "빈 상태");
  }
  manage = false;
  assert.ok(!(await render()).includes(link), "workspace.settings 권한이 없으면 링크 없음");
  console.log("PASS integrations reply address");
}
main().catch((e) => { console.error(e); process.exit(1); });
