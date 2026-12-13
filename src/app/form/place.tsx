import { redirect } from "next/navigation";
import { currentUser } from "@/lib/console-auth";
import FormShell from "./FormShell";
import { t, type Locale } from "@/lib/i18n";

// 콘솔 자리 화면: 로그인하지 않았으면 로그인 화면으로 보낸다(로그인은 quiry.me 와 함께 쓴다).
export async function ConsolePlace(path: string, title: string, locale: Locale = "ko") {
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(path)}`);
  return <FormShell title={title}><p>{t(locale, "form.fl.place.soon")}</p></FormShell>;
}
