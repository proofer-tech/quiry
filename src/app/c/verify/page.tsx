import type { Metadata } from "next";
import { redirect } from "next/navigation";
import "../c.css";
import { appCtx } from "../data";
import VerifyForm from "./VerifyForm";
import { t } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: t((await appCtx()).L, "app.verify.bar") };
}

export const dynamic = "force-dynamic";

// 이메일 추가 확인(MobileVerify): 로그인한 고객만. 확인되면 계정에 이메일이 붙고 내 정보로 돌아간다
export default async function CVerify() {
  const { s, L } = await appCtx();
  if (!s) redirect("/c");
  const keys = ["back", "bar", "emailTitle", "emailLead", "emailLabel", "send", "title", "sent", "digit", "code", "attempts", "resend", "confirm", "spam", "retype", "err.invalid_email", "err.code_mismatch", "err.code_expired", "err.too_many_attempts", "err.email_taken", "err.other"];
  return <VerifyForm tx={Object.fromEntries(keys.map((k) => [k, t(L, `app.verify.${k}`)]))} />;
}
