// loader/core.js(코어), chat.js(public/m/chat.js), form.js(public/m/form.js), m.js(옛 w.js 용 런타임)를 압축해 public/ 으로 낸다(빌드 전에 자동 실행). 모두 gzip 3KB 예산이다.
// 옛 설치(quiry.me/w.js, chat.quiry.me/w.js)는 core.js 를 w.js 로 복사해 낸다(코어가 /w.js 로 불리면 chat 모듈을 자동으로 불러온다)
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { gzipSync } from "fflate"; // zlib 은 Node 버전마다 결과가 달라(Vercel 이 6~35B 더 큼) 순수 JS deflate 로 고정한다
import { minify } from "terser";
await mkdir(new URL("../public/m/", import.meta.url), { recursive: true });
await writeFile(new URL("../public/w.css", import.meta.url), (await readFile(new URL("../loader/w.css", import.meta.url), "utf8")).trim()); // 패널 스타일(w.js 가 처음 연결할 때 받는다)
await writeFile(new URL("../public/m/form.css", import.meta.url), (await readFile(new URL("../loader/form.css", import.meta.url), "utf8")).trim()); // 설문 불러오는 무대 스타일(form.js 가 열 때 링크한다)
let over = false;
for (const name of ["core", "m/chat", "m/form", "m/term", "m"]) {
  const src = await readFile(new URL(`../loader/${name.replace("m/", "")}.js`, import.meta.url), "utf8");
  const out = await minify(src, { ecma: 2020, compress: { passes: 4, unsafe: true, unsafe_arrows: true, unsafe_methods: true, pure_getters: true, keep_fargs: false, hoist_props: true }, mangle: true, format: { comments: false, ascii_only: true } });
  await writeFile(new URL(`../public/${name}.js`, import.meta.url), out.code);
  const gz = gzipSync(Buffer.from(out.code), { level: 9 }).length;
  if (name == "core") await writeFile(new URL("../public/w.js", import.meta.url), out.code);
  console.log(`${name}.js ${out.code.length}B, gzip ${gz}B`);
  if (gz > 2972) { console.error(`${name}.js 가 gzip 2972B(3KB 에서 100B 여유)를 넘었습니다`); over = true; }
}
if (over) process.exit(1);
