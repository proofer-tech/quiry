import "server-only";
import { z } from "zod";
import { consentBlocked, consentStatus, dbDeps, MAX_ENTRIES, writeConsents } from "../consent-api";
import { contactInScope, err, json, requireKey, T, tokOf, type Srv } from "./guard";

// 공개 동의 API(/api/v1/consents)와 같은 동작. 읽기는 contact.read, 쓰기는 contact.edit
const ref = { contact_id: z.string().uuid().optional(), external_id: z.string().max(200).optional().describe("회원 식별 필드 / your member id") };

export function registerConsent(server: Srv) {
  server.registerTool("get_consent_status", {
    title: T("mcp.getConsentStatus.title"),
    description: T("mcp.getConsentStatus.description"),
    inputSchema: z.object({ ...ref, item: z.string().max(80).optional() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.read");
    if (no) return no;
    if (await consentBlocked(t.workspaceId)) return err(T("mcp.error.workspaceLocked"));
    const r = await consentStatus(dbDeps((id) => contactInScope(t, id)), t.workspaceId, a, a.item);
    return "error" in r ? err(r.error) : json(r);
  });

  server.registerTool("record_consent", {
    title: T("mcp.recordConsent.title"),
    description: T("mcp.recordConsent.description"),
    inputSchema: z.object({ entries: z.array(z.object({
      ...ref, item: z.string().max(80), action: z.enum(["grant", "withdraw"]), occurred_at: z.string().optional(), text_version: z.string().optional(), source: z.enum(["api", "import"]).optional(),
    })).min(1).max(MAX_ENTRIES) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "contact.edit");
    if (no) return no;
    if (await consentBlocked(t.workspaceId)) return err(T("mcp.error.workspaceLocked"));
    return json({ results: await writeConsents(dbDeps((id) => contactInScope(t, id)), t.workspaceId, t.accountId, a.entries, { via: "mcp", token_id: t.apiTokenId }) });
  });
}
