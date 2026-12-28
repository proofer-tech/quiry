// src/app/term 아래 t(L, "term.x") 리터럴 키와 `term.copy.${k}` 배열 키가 사전(ko, en)에 모두 있는지 확인한다.
import fs from "node:fs";
import path from "node:path";
const dict = ["i18n", "i18n-term", "i18n-import"].map((n) => fs.readFileSync(`src/lib/${n}.ts`, "utf8")).join("");
// ko, en 사전에 각각 한 번씩 정의되므로 정의가 2건 이상이어야 한다.
const cnt = (k) => dict.split(`"${k}":`).length - 1;
const ko = "ko", en = "en";
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const miss = [];
const has = (s, k) => cnt(k) >= 2;
for (const f of walk("src/app/term").filter((f) => /\.tsx?$/.test(f))) {
  const src = fs.readFileSync(f, "utf8");
  for (const m of src.matchAll(/\bt\(\s*\w+\s*,\s*"([\w.]+)"/g)) for (const [n, s] of [["ko", ko], ["en", en]]) if (!has(s, m[1])) miss.push(`${f} ${m[1]} (${n})`);
  const arr = src.match(/const kc = \[([^\]]*)\]/);
  if (arr) for (const k of [...arr[1].matchAll(/"(\w+)"/g)].map((x) => x[1])) for (const [n, s] of [["ko", ko], ["en", en]]) if (!has(s, `term.copy.${k}`)) miss.push(`${f} term.copy.${k} (${n})`);
}
if (miss.length) { console.error("누락:\n" + miss.join("\n")); process.exit(1); }
console.log("ok");
