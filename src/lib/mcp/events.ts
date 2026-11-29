import "server-only";
import { z } from "zod";
import { db, must } from "../db";
import { denied, json, T, tokOf, type Srv } from "./guard";

// 이벤트 기록은 워크스페이스 단위 권한(audit.read)이라 사이트 범위가 없다. 콘솔 감사 화면과 같다.
export function registerEvents(server: Srv) {
  server.registerTool("list_events", {
    title: T("mcp.listEvents.title"),
    description: T("mcp.listEvents.description"),
    inputSchema: z.object({ type: z.string().optional(), limit: z.number().int().min(1).max(200).default(50) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    if (!t.keys.has("audit.read")) return denied("audit.read");
    let q = db().from("events").select("id,type,aggregate_type,aggregate_id,actor,payload,created_at").eq("workspace_id", t.workspaceId).order("id", { ascending: false }).limit(a.limit);
    if (a.type) q = q.eq("type", a.type);
    return json(must(await q));
  });
}
