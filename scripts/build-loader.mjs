// loader/w.js 를 압축해 public/w.js 로 낸다(빌드 전에 자동 실행)
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { minify } from "terser";
const src = await readFile(new URL("../loader/w.js", import.meta.url), "utf8");
const out = await minify(src, { compress: { passes: 2 }, mangle: true, format: { comments: false } });
await mkdir(new URL("../public/", import.meta.url), { recursive: true });
await writeFile(new URL("../public/w.js", import.meta.url), out.code);
const gz = gzipSync(out.code).length;
console.log(`w.js ${out.code.length}B, gzip ${gz}B`);
if (gz > 3072) { console.error("로더가 3KB(gzip)를 넘었습니다"); process.exit(1); }
