// SitePick 서버 렌더 시험: 파비콘 없는 사이트는 이름 첫 글자, 있으면 이미지, 모든 사이트 항목과 sender 문구. 실행: npx -y tsx scripts/test-site-pick.tsx
(require as any).extensions[".css"] = () => {};
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const SitePick = require("../src/components/console/SitePick").default;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const items = [{ key: "a", name: "프루퍼", sub: "proofer.tech", icon: "https://x.co/a.png", href: "/w/a" }, { key: "b", name: "pofol", sub: "pofol.works", icon: null, href: "/w/b" }];
const h = renderToStaticMarkup(React.createElement(SitePick, { locale: "ko", current: items[1], items, footHref: "/f", open: true }));
ok(/<span class="qsp-fav"[^>]*>P<\/span>/.test(h), "아이콘 없는 현재 사이트는 이름 첫 글자 P");
ok(h.includes('<img src="https://x.co/a.png"'), "아이콘 있는 항목은 이미지");
ok(h.includes('aria-current="true"') && h.includes("사이트 추가") && !h.includes("모든 사이트"), "현재 표시, 바닥 링크, all 없으면 모든 사이트 없음");
const s = renderToStaticMarkup(React.createElement(SitePick, { locale: "en", kind: "sender", variant: "field", all: { href: "/all" }, current: "all", items, footHref: "/f", open: true }));
ok(s.includes("All sites") && s.includes("2 sites") && s.includes("Manage senders") && s.includes("qsp-field") && s.includes("qsp-full"), "sender, field, 모든 사이트, 영어 문구");
