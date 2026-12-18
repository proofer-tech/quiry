// 일회성 이관: src/legal 의 quiry 약관 셋을 워크스페이스 proofer 의 사이트 quiry 항목으로 옮긴다(dira 884fda23).
// 실행: DIRA_ENV run --keys SUPABASE_URL,SUPABASE_SECRET_KEY -- env NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/migrate-quiry-legal.ts [--apply]
// 다시 돌려도 안전하다: 같은 이름의 항목은 재사용하고 같은 시행일 판이 이미 배포돼 있으면 건너뛴다.
// 되돌리기: 항목 삭제 경로(콘솔 항목 삭제 또는 consent_items 행 delete)로 항목 셋을 지운다. 배포한 문구만 따로 지울 수는 없다.
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { db, must } from "../src/lib/db";
import { cmdConsent } from "../src/lib/consent-items";
import { LEGAL, PRIVACY_EDITIONS, TERMS_EDITIONS, fmtLegalDate } from "../src/lib/legal";
import { inline, parseMd, type Block } from "../src/lib/legal-md";

const W = "e7453398-f273-47e4-91fa-e3e8acce7529"; // proofer
const SITE = "d268354f-5fb2-4f28-afcd-6f163fbc2d57"; // quiry
const ACTOR = process.env.ACTOR || null; // published_by 로 남는다
const apply = process.argv.includes("--apply");

type Ed = { file: string; posted: string; effective: string };
const DOCS: { name: string; eds: Ed[] }[] = [
  { name: "이용약관", eds: [...TERMS_EDITIONS].reverse().map((e) => ({ file: e.file, posted: e.date, effective: e.effective })) },
  { name: "개인정보 처리위탁 약관", eds: [{ file: "dpa.ko.md", posted: "2026-11-29", effective: "2026-11-30" }] },
  { name: "개인정보 처리방침", eds: [...PRIVACY_EDITIONS].reverse().map((e) => ({ file: e.file, posted: e.date, effective: e.effective })) },
];

const TOKEN = /\{\{(\w+)(?::([^}]*))?\}\}/g;
// 지금 한국어 화면(tokenNode)과 같은 규칙: LEGAL 값(EffectiveDate 키는 긴 날짜), 없으면 제안값, 없으면 "미정"
const fill = (md: string) => md.replace(TOKEN, (_, k: string, p?: string) => {
  const v = (LEGAL as unknown as Record<string, string>)[k];
  return v ? (/EffectiveDate$/.test(k) ? fmtLegalDate(v, "ko") : v) : p || "미정";
});
// inline 이 돌려주는 노드(글자, b, 조각, 미정 칩 span)를 글자로 편 것. 칩은 글자만 남기고 b 는 ** 로 표시한다(채운 글과 비교하려고)
const ser = (n: ReactNode): string => Array.isArray(n) ? n.map(ser).join("") : typeof n === "string" || typeof n === "number" ? String(n)
  : n && typeof n === "object" && "props" in n ? ((n as { type: unknown; props: { children?: ReactNode } }).type === "b" ? `**${ser(n.props.children)}**` : ser(n.props.children)) : "";
const flat = (md: string) => JSON.stringify(parseMd(md).map((b: Block) => {
  const r = (s: string) => ser(inline(s, "ko"));
  if (b.t === "table") return { ...b, head: b.head.map(r), rows: b.rows.map((x) => x.map(r)) };
  if (b.t === "ul" || b.t === "ol") return { ...b, items: b.items.map((i) => ({ text: r(i.text), sub: i.sub.map(r) })) };
  return { ...b, text: r(b.text) };
}));

for (const d of DOCS) for (const e of d.eds) {
  const raw = readFileSync(`src/legal/${e.file}`, "utf8");
  const body = fill(raw);
  if (body.includes("{{")) throw new Error(`${e.file}: {{ 남음`);
  if (flat(raw) !== flat(body)) throw new Error(`${e.file}: 화면 글자 불일치`);
  console.log(`비교 일치 ${d.name} ${e.posted}->${e.effective} ${e.file} (${body.length}자)`);
}
if (!apply) { console.log("dry-run 끝. --apply 로 배포"); process.exit(0); }

for (const d of DOCS) {
  const found = must(await db().from("consent_items").select("id").eq("workspace_id", W).eq("widget_id", SITE).eq("name", d.name)) as { id: string }[];
  const item = found[0]?.id ?? (await cmdConsent<{ id: string }>(W, ACTOR as string, "item_create", { site_id: SITE, name: d.name })).id;
  console.log(d.name, found[0] ? "재사용" : "생성", item);
  for (const e of d.eds) {
    const had = must(await db().from("consent_texts").select("id").eq("item_id", item).eq("effective_on", e.effective).not("published_at", "is", null)) as unknown[];
    if (had.length) { console.log("  건너뜀", e.effective); continue; }
    const body = fill(readFileSync(`src/legal/${e.file}`, "utf8"));
    const t = await cmdConsent<{ id: string }>(W, ACTOR as string, "text_create", { item_id: item, effective_on: e.effective, body });
    await cmdConsent(W, ACTOR as string, "text_publish", { text_id: t.id, deploy_note: `이관: src/legal/${e.file}, 판 ${e.posted}`, effective_on: e.effective, posted_on: e.posted, notify: "none", unfavorable: false });
    console.log("  배포", e.posted, "->", e.effective, t.id);
  }
}
