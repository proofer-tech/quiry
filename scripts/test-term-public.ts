import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classify, blocks, toc, diffBlocks, TEXT_COLS, type PubText } from "../src/lib/term-public";

const mk = (effective_on: string, seq = 1, published = true): PubText => ({ id: effective_on + seq, effective_on, seq, version: `${effective_on}-${seq}`, body: "b", published_at: published ? "2026-01-01T00:00:00Z" : (null as unknown as string) });
const v = classify([mk("2026-06-01"), mk("2026-12-14"), mk("2027-01-15"), mk("2027-02-01", 1, false)], "2026-12-20");
assert.equal(v.current?.version, "2026-12-14-1");
assert.deepEqual(v.upcoming.map((t) => t.version), ["2027-01-15-1"]); // 미배포는 안 보인다
assert.deepEqual(v.past.map((t) => t.version), ["2026-06-01-1"]);
assert.equal(v.past[0].until, "2026-12-13");
assert.equal(v.shown?.version, "2026-12-14-1");
assert.equal(classify([mk("2026-06-01")], "2026-12-20", "2027-02-01-1").shown, null); // 없는 고정 주소
assert.equal(classify([mk("2027-01-15")], "2026-12-20").shown?.version, "2027-01-15-1"); // 현재가 없으면 예정 버전
assert.equal(classify([mk("2026-12-14", 2), mk("2026-12-14", 1)], "2026-12-14").current?.seq, 2);

const b = blocks("제1조 (목적)\n이 약관은 목적을 정합니다.\n\n제2조 (신청)\n신청은 접수 때 시작됩니다.\n\n부칙: 시행합니다.");
assert.deepEqual(toc(b).map((x) => x.text), ["제1조 (목적)", "제2조 (신청)", "부칙: 시행합니다."]);
const d = diffBlocks(blocks("제1조\n가\n\n제2조\n나"), blocks("제1조\n가\n\n제2조\n다"));
assert.deepEqual(d.map((r) => r.op), ["same", "same", "same", "del", "add"]);
// D25: 배포 메모는 읽지도 싣지도 않는다
assert.ok(!/deploy_note/.test(TEXT_COLS));
for (const f of ["src/lib/term-data.ts", "src/lib/term-public.ts", "src/app/term/p/[ws]/[item]/[[...ver]]/page.tsx"]) assert.ok(!/deploy_note/.test(readFileSync(f, "utf8").replace(/^\/\/.*\n/gm, "")), f);
console.log("term-public ok");
// D32: 하단 quiry 게시 표시. Free 는 항상 켜짐, Partner 는 끄면 사라지고 저장된다
import { termShowsBrand, applyTerm, readTerm } from "../src/lib/term-settings";
import { t } from "../src/lib/i18n";
assert.equal(termShowsBrand({}, "free"), true);
assert.equal(termShowsBrand({ term: { show_quiry: false } }, "free"), true); // Free 는 저장값이 있어도 켜짐
const off = applyTerm({}, "partner", { showQuiry: false }, "a1", new Date());
assert.ok(off.ok);
const saved = { term: off.ok ? off.term : {} };
assert.equal(readTerm(saved, "partner").showQuiry, false);
assert.equal(termShowsBrand(saved, "partner"), false);
assert.equal(termShowsBrand(saved, "free"), true); // 내려가면 다시 켜짐, 값은 남는다
assert.ok(t("ko", "term.pub.brand").includes("quiry") && t("en", "term.pub.brand").includes("quiry") && t("en", "term.pub.brand") !== t("ko", "term.pub.brand"));
const src = readFileSync("src/app/term/p/[ws]/[item]/[[...ver]]/page.tsx", "utf8");
assert.ok(/brand && <a className="brand"/.test(src) && /termShowsBrand\(d\.ws\.settings/.test(src)); // 페이지가 이 판정으로만 표시한다
console.log("term-brand ok");
// 결함 셋(7b2d94e1): pub.css 경로, 임베드 화면, 템플릿 키 주소
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
const pdir = "src/app/term/p/[ws]/[item]/[[...ver]]";
const css = /import "(\.[^"]*pub\.css)"/.exec(src)?.[1] ?? "";
assert.ok(existsSync(resolve(pdir, css)), "pub.css import 경로가 실제 파일이어야 한다");
for (const k of ['"inline"', '"layer"', 'sp.embed === "1"', "HeightBridge", "CloseButton"]) assert.ok(src.includes(k), k);
assert.ok(/em === "inline"[\s\S]*HeightBridge/.test(src) && !/inline[\s\S]{0,40}CloseButton/.test(src.split("return (\n      <div className={`tp emb")[0]), "inline 은 높이만, 닫기는 modal 과 layer");
const bridge = readFileSync(`${pdir}/Bridge.tsx`, "utf8");
assert.ok(/quiry: true/.test(bridge) && /"term-height"/.test(bridge) && /"term-close"/.test(bridge)); // loader/term.js 가 기다리는 메시지
const loader = readFileSync("loader/term.js", "utf8");
assert.ok(/m\.type == "term-height"/.test(loader) && /m\.type == "term-close"/.test(loader) && /"\?embed=" \+ e/.test(loader) && /"layer" : "1"/.test(loader) && /"inline"/.test(loader));
const data = readFileSync("src/lib/term-data.ts", "utf8");
assert.ok(/"template_key", k\)/.test(data) && /cands\.length > 1/.test(data), "템플릿 키(privacy)도 받고 사이트마다 있으면 배포한 항목을 연다");
console.log("term-embed ok");

// 마크다운 렌더: 표, 목록, 굵게, 링크, HTML 이스케이프, 안전하지 않은 scheme
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MdBlock } from "../src/lib/term-md";
const md = (t: string) => renderToStaticMarkup(createElement(MdBlock, { text: t }));
const tbl = "| 항목 | 기간 |\n| --- | --- |\n| 이름 | **1년** |\n| 메일 | [문의](mailto:a@b.kr) |";
const m1 = md(tbl);
assert.match(m1, /<table>.*<th>항목<\/th>.*<td><strong>1년<\/strong><\/td>.*href="mailto:a@b.kr"/);
assert.equal((m1.match(/<tr>/g) ?? []).length, 3);
assert.match(md("1. 가\n2. 나"), /<ol><li>가<\/li><li>나<\/li><\/ol>/);
assert.match(md("- 가\n- 나"), /<ul><li>가<\/li><li>나<\/li><\/ul>/);
assert.match(md("[x](https://q.kr)"), /<a href="https:\/\/q.kr"/);
const bad = md("<script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1))");
assert.ok(!bad.includes("<script") && !bad.includes("<img") && !bad.includes("<a "));
assert.ok(bad.includes("&lt;script&gt;") && bad.includes("[x](javascript:alert(1))"));
// 표는 한 블록: 셀 하나만 바뀌면 표 블록 하나가 del+add
const t2 = tbl.replace("1년", "2년");
const dd = diffBlocks(blocks("## 보유\n\n" + tbl + "\n\n끝"), blocks("## 보유\n\n" + t2 + "\n\n끝"));
assert.deepEqual(dd.map((r) => r.op), ["same", "del", "add", "same"]);
assert.deepEqual(toc(blocks("## 보유\n\n" + tbl)).map((x) => x.text), ["보유"]);
console.log("md ok");
