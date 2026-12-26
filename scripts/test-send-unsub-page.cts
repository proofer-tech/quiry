// 수신 거부 화면(/u/<토큰>): 유효한 토큰에서 클라이언트 컴포넌트에 함수를 넘기면 서버 렌더가 500 이 된다.
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const req = require;
const stub = (id: string, exports: unknown) => { const f = req.resolve(id); req.cache[f] = { id: f, filename: f, loaded: true, exports, children: [], paths: [] } as never; };
require.extensions[".css"] = () => {};
let lang = "ko";
let info = { workspace: "가게", email: "a@b.co", off: false, offAt: null as string | null, sender: {} };
stub("server-only", {});
stub("next/headers", { headers: async () => new Headers({ "accept-language": lang }) });
stub("../src/lib/send-data", { recipientInfo: async () => info, unsubscribe: async () => true });
const { default: Page } = require("../src/app/send/u/[token]/page") as typeof import("../src/app/send/u/[token]/page");
const { UnsubForm } = require("../src/app/send/u/[token]/UndoButton") as typeof import("../src/app/send/u/[token]/UndoButton");

type El = React.ReactElement<Record<string, unknown>>;
const find = (n: unknown): El | undefined => Array.isArray(n) ? n.map(find).find(Boolean)
  : React.isValidElement(n) ? ((n as El).type === UnsubForm ? (n as El) : find((n as El).props.children)) : undefined;
const noFunction = (v: unknown, path: string): void => {
  assert.notEqual(typeof v, "function", `${path} 가 함수다`);
  if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) noFunction(x, `${path}.${k}`);
};

async function main() {
for (const l of ["ko", "en"]) for (const off of [false, true]) {
  lang = l; info = { ...info, off, offAt: off ? "2026-12-01T00:00:00Z" : null };
  const shell = (await Page({ params: Promise.resolve({ token: "abcdefgh12345678" }) })) as El;
  const form = find((shell.type as (p: unknown) => El)(shell.props));
  assert.ok(form, "UnsubForm 이 있다");
  noFunction(form.props, "UnsubForm");
  const html = renderToStaticMarkup(form);
  if (off) { assert.match(html, /가게/); assert.match(html, /2026\. 12\. 01/); assert.doesNotMatch(html, /\{date\}/); }
}
console.log("ok send unsub page");
}
main();
