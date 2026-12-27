import "server-only";
import { db, must } from "@/lib/db";
import type { ConsoleCtx } from "@/lib/console-auth";
import { servicesOn, type ServiceId } from "@/lib/services-on";
import { cancelScheduledOnOff } from "@/lib/send-data";
import { audit } from "./index";

// 서비스 켜기와 끄기(연동 화면과 가져오기가 같이 쓴다). 권한(workspace.settings)은 호출자가 확인한다. 이미 그 값이면 아무것도 하지 않고 false
export async function setService(c: ConsoleCtx, id: ServiceId, next: boolean): Promise<boolean> {
  const row = must(await db().from("workspaces").select("settings").eq("id", c.workspace.id).single()) as { settings: Record<string, unknown> | null };
  const cur = servicesOn(row.settings);
  if (cur[id] === next) return false;
  const settings = { ...(row.settings ?? {}), services: { ...cur, [id]: next } };
  must(await db().from("workspaces").update({ settings }).eq("id", c.workspace.id).select("id").single());
  await audit(c, "workspace.services_updated", "workspace", c.workspace.id, { service: id, on: next });
  // 센드를 끄면 예약된 발송은 취소한다(보낸 기록과 고객의 받기 값은 그대로). 끄기 확인 창에 건수를 미리 보여 준다
  if (id === "send" && !next) await cancelScheduledOnOff(c.workspace.id, { type: "operator", id: c.account.id });
  return true;
}
