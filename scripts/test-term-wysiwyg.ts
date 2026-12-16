// 동의 문구 위지윅: 라운드트립, 도구 막대 명령, 원문 왕복, 읽기 전용, 미리보기(MdBlock) 렌더
import { JSDOM } from "jsdom";
const dom = new JSDOM("<!doctype html><div id=r></div>");
for (const k of ["window", "document", "navigator", "Node", "Element", "HTMLElement", "MutationObserver", "DOMParser", "getComputedStyle", "requestAnimationFrame"] as const) {
  const v = (dom.window as any)[k];
  Object.defineProperty(globalThis, k, { value: typeof v === "function" ? v.bind?.(dom.window) && v : v, configurable: true, writable: true });
}
(globalThis as any).requestAnimationFrame = (f: () => void) => setTimeout(f, 0);
(globalThis as any).document.createRange ??= () => ({ setStart() {}, setEnd() {}, getBoundingClientRect: () => ({}), getClientRects: () => [] });
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h } from "react";
(async () => {
  const { Editor } = await import("@tiptap/core");
  const { Markdown } = await import("@tiptap/markdown");
  const { extensions, normalize, roundtrip } = await import("../src/app/term/md-wysiwyg");
  const { DEFAULT_TEXTS } = await import("../src/lib/term-defaults");
  const { MdBlock } = await import("../src/lib/term-md");

  // 1. 라운드트립: 템플릿 4개 + 표, 링크, 번호 목록, 글머리 목록이 든 문구
  const rich = "[필수] 약관\n{사이트 이름}(은)는 **굵게** 와 *기울임* [링크](https://a.com)\n\n1. 하나\n2. 둘\n\n- 가\n- 나\n\n| 구분 | 내용 |\n| --- | --- |\n| a | b |\n| c | [d](https://x.io) |";
  for (const s of [...Object.values(DEFAULT_TEXTS), rich]) assert.equal(roundtrip(s), s);

  const mk = (content = "", editable = true) => {
    const el = document.createElement("div"); document.body.appendChild(el);
    return new Editor({ element: el, extensions: [...extensions(), Markdown], content, contentType: "markdown", editable });
  };
  const md = (e: InstanceType<typeof Editor>) => normalize(e.getMarkdown());

  // 2. 도구 막대 명령(MdEditor 가 쓰는 것과 같은 체인)
  let e = mk("글"); e.commands.selectAll();
  e.chain().focus().toggleBold().run(); assert.equal(md(e), "**글**");
  e.chain().focus().toggleBold().toggleItalic().run(); assert.equal(md(e), "*글*");
  e = mk("글"); e.commands.selectAll(); e.chain().focus().toggleBulletList().run(); assert.equal(md(e), "- 글");
  e = mk("글"); e.commands.selectAll(); e.chain().focus().toggleOrderedList().run(); assert.equal(md(e), "1. 글");
  e = mk("글"); e.commands.selectAll(); e.chain().focus().setLink({ href: "https://a.com" }).run(); assert.equal(md(e), "[글](https://a.com)");
  e = mk(""); e.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run(); assert.match(md(e), /^\| {1,}\| {1,}\|\n\| --- \| --- \|\n/);
  e = mk(""); e.chain().focus().insertContent("{사이트 이름}").run(); assert.equal(md(e), "{사이트 이름}");

  // 3. 원문 보기에서 고친 내용이 위지윅으로 돌아와도 유지
  e = mk("처음"); e.commands.setContent(rich + "\n\n끝", { contentType: "markdown" }); assert.equal(md(e), rich + "\n\n끝");

  // 4. 표와 링크를 위지윅으로 만든 마크다운을 MdBlock 이 표와 a 로 그린다
  e = mk("[이름](https://a.com)\n\n| a | b |\n| --- | --- |\n| 1 | [x](https://b.com) |");
  const html = renderToStaticMarkup(h(MdBlock, { text: md(e) }));
  assert.match(html, /<table>.*<th>a<\/th>.*<a href="https:\/\/b\.com"[^>]*>x<\/a>/); assert.match(html, /<a href="https:\/\/a\.com"[^>]*>이름<\/a>/);
  assert.match(renderToStaticMarkup(h(MdBlock, { text: "*기울임*" })), /<em>기울임<\/em>/);

  // 5. 읽기 전용
  e = mk("글", false); assert.equal(e.isEditable, false);
  console.log("term-wysiwyg ok"); process.exit(0);
})().catch((x) => { console.error(x); process.exit(1); });
