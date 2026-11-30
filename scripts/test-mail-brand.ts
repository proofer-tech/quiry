// Partner 메일 푸터에서 quiry 표시가 빠지는지 확인한다. 실행: npx -y tsx --conditions=react-server scripts/test-mail-brand.ts
import { mailLayout } from "../src/lib/mail";
const base = { brand: { name: "acme" }, preheader: "p", title: "t", body: "b", footNote: "f", footLink: { label: "설정", url: "https://x/y" } };
const free = mailLayout(base), partner = mailLayout({ ...base, hideBrand: true });
const ok = free.includes("favicon-32.png") && free.includes(">quiry<") && !partner.includes("favicon-32.png") && !partner.includes(">quiry<") && partner.includes("https://x/y");
console.log(ok ? "ok" : "FAIL"); process.exit(ok ? 0 : 1);
