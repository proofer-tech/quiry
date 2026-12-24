// quiry.me 의 로그인 뒤 첫 화면 주소: /auth/enter 는 q_last_ws 를 남기고 /console 로, 로그인 next 기본값도 /console
import assert from "node:assert/strict";
import { GET } from "../src/app/auth/enter/route";
import { enterPath } from "../src/lib/base-url";
import { safeNext } from "../src/lib/safe-next";

(async () => {
  const r = await GET(new Request("https://quiry.me/auth/enter?ws=acme"));
  assert.equal(r.status, 303);
  assert.equal(new URL(r.headers.get("location")!).pathname, "/console");
  assert.match(r.headers.get("set-cookie") ?? "", /q_last_ws=acme/);
  assert.equal(safeNext(undefined), "/console");
  assert.equal(enterPath("quiry.me", "acme"), "/auth/enter?ws=acme");
  assert.equal(enterPath("chat.quiry.me", "acme"), "/console/acme/inbox");
  assert.equal(enterPath("form.quiry.me", "acme"), "/console/acme");
  console.log("ok");
})();
