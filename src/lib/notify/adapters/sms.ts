import "server-only";
import { z } from "zod";
import type { Adapter } from "../types";

// 문자 어댑터 자리. 사업자(발신번호 등록)가 정해지면 send 만 채운다.
export const smsAdapter: Adapter = {
  kind: "sms",
  label: "문자 (준비 중)",
  configSchema: z.object({ provider: z.string().optional() }).passthrough(),
  targetSchema: z.object({ phone: z.string() }).passthrough(),
  async send() {
    return { status: "skipped", error: "sms_not_configured" };
  },
};
