import { redirect } from "next/navigation";
import { currentUser } from "@/lib/console-auth";
import FormShell from "./FormShell";

// 콘솔 자리 화면: 로그인하지 않았으면 로그인 화면으로 보낸다(로그인은 quiry.me 와 함께 쓴다).
export async function ConsolePlace(path: string, title: string) {
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(path)}`);
  return <FormShell title={title}><p>준비 중인 화면이에요.</p></FormShell>;
}
