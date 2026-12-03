// loader/w.js, loader/f.js 를 압축해 public/ 으로 낸다(빌드 전에 자동 실행). 둘 다 gzip 3KB 예산이다
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { minify } from "terser";
await mkdir(new URL("../public/", import.meta.url), { recursive: true });
let over = false;
for (const name of ["w", "f"]) {
  const src = await readFile(new URL(`../loader/${name}.js`, import.meta.url), "utf8");
  const out = await minify(src, { compress: { passes: 2 }, mangle: true, format: { comments: false } });
  await writeFile(new URL(`../public/${name}.js`, import.meta.url), out.code);
  const gz = gzipSync(out.code).length;
  console.log(`${name}.js ${out.code.length}B, gzip ${gz}B`);
  if (gz > 3072) { console.error(`${name}.js 가 3KB(gzip)를 넘었습니다`); over = true; }
}
if (over) process.exit(1);
