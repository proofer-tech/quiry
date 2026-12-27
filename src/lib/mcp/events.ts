import "server-only";
import { z } from "zod";
import { db, must, parts } from "../db";
import { denied, json, T, tokOf, type Srv } from "./guard";

// 이벤트 기록은 워크스페이스 단위 권한(audit.read)이라 사이트 범위가 없다. 콘솔 감사 화면과 같다.
export function registerEvents(server: Srv) {
  server.registerTool("list_events", {
    title: T("mcp.listEvents.title"),
    description: T("mcp.listEvents.description"),
    inputSchema: z.object({
      type: z.string().optional(), types: z.array(z.string()).max(30).optional().describe(T("mcp.listEvents.param.types")),
      contact_id: z.string().uuid().optional().describe(T("mcp.listEvents.param.contactId")),
      since: z.string().optional(), until: z.string().optional(),
      limit: z.number().int().min(1).max(200).default(50),
    }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    if (!t.keys.has("audit.read")) return denied("audit.read");
    const build = () => {
      let q = db().from("events").select("id,type,aggregate_type,aggregate_id,actor,payload,created_at").eq("workspace_id", t.workspaceId)
        .neq("type", "workspace.usage_threshold").order("id", { ascending: false }).limit(a.limit); // 프루퍼 운영 알림 기록은 고객에게 보이지 않는다
      if (a.type) q = q.eq("type", a.type);
      if (a.types?.length) q = q.in("type", a.types);
      if (a.since) q = q.gte("created_at", a.since);
      if (a.until) q = q.lt("created_at", a.until);
      return q;
    };
    type Row = { id: number; payload: Record<string, unknown> | null };
    let rows: Row[];
    if (a.contact_id) {
      // 고객 상세 활동과 같은 범위: 그 고객과 그 고객 문의에 붙은 이벤트
      const convs = (must(await db().from("conversations").select("id").eq("workspace_id", t.workspaceId).eq("contact_id", a.contact_id).limit(500)) as { id: string }[]).map((c) => c.id);
      rows = [];
      for (const p of parts([a.contact_id, ...convs])) rows.push(...must(await build().in("aggregate_id", p)) as Row[]);
      rows.sort((x, y) => y.id - x.id).splice(a.limit);
    } else rows = must(await build()) as Row[];
    // 잠긴 고객의 문의 이벤트는 미리보기 글을 뺀다(콘솔 화면이 숨기는 값)
    const convIds = [...new Set(rows.flatMap((r) => (typeof r.payload?.preview === "string" && typeof r.payload.conversation_id === "string" ? [r.payload.conversation_id] : [])))];
    if (convIds.length) {
      const lockedConvs = new Set((must(await db().from("conversations").select("id,contacts!inner(locked_at)").in("id", convIds).not("contacts.locked_at", "is", null)) as { id: string }[]).map((c) => c.id));
      for (const r of rows) if (lockedConvs.has(String(r.payload?.conversation_id))) r.payload = { ...r.payload, preview: null };
    }
    return json(rows);
  });
}
