// Supabase Auth 메일 템플릿 생성. 실행: npx -y tsx --conditions=react-server scripts/auth-mail-templates.ts
// supabase/templates/*.html 을 만든다. 제목과 연결은 supabase/config.toml 에 있다.
// 다른 Auth 메일(recovery, invite, reauthentication)은 쓰는 곳이 없어 만들지 않는다. 쓰게 되면 같은 방식으로 여기에 더한다.
// Supabase 템플릿은 언어를 못 가르므로 한국어만 만든다. {{ .X }} 는 Supabase(Go 템플릿)가 채운다.
import { mkdirSync, writeFileSync } from "node:fs";
import { mailLayout, esc } from "../src/lib/mail";
import { t } from "../src/lib/i18n";

const L = "ko", brand = { name: "quiry", logo: "https://quiry.me/brand/quiry-app-icon-192.png" };
const V = { email: "{{ .Email }}", newEmail: "{{ .NewEmail }}" };
const make = (k: "login" | "change") => mailLayout({
  brand, preheader: t(L, `mail.auth.${k}.preheader`), title: t(L, `mail.auth.${k}.title`),
  body: `<p style="margin:0">${esc(t(L, `mail.auth.${k}.lead`, V))}</p>`, hint: t(L, `mail.auth.${k}.hint`),
  button: { label: t(L, `mail.auth.${k}.button`), url: "{{ .ConfirmationURL }}" }, footNote: t(L, `mail.auth.${k}.footNote`),
}, L);

mkdirSync("supabase/templates", { recursive: true });
writeFileSync("supabase/templates/magic_link.html", make("login"));
writeFileSync("supabase/templates/confirmation.html", make("login"));
writeFileSync("supabase/templates/email_change.html", make("change"));
console.log("supabase/templates/{magic_link,confirmation,email_change}.html");
