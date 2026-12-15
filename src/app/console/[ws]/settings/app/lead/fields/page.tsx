import { revalidatePath } from "next/cache";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import { db, must } from "@/lib/db";
import * as ct from "@/lib/lead";
import ContactFields, { type Act } from "./ContactFields";

export const dynamic = "force-dynamic";

// ponytail: 항목마다 count 쿼리 한 번. 필드와 태그가 수백 개가 되면 rpc 한 번으로 묶는다
async function counts(table: string, col: string, ids: string[]) {
  const out: Record<string, number> = {};
  await Promise.all(ids.map(async (id) => {
    const r = await db().from(table).select("*", { count: "exact", head: true }).eq(col, id);
    if (r.error) throw r.error;
    out[id] = r.count ?? 0;
  }));
  return out;
}

export default async function ContactFieldsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, undefined, "settings/app/lead/fields");
  const wsId = ctx.workspace.id;
  const T = (k: string) => t(ctx.locale, k);
  const [defs, tags] = await Promise.all([ct.listFieldDefs(wsId, true), ct.listTags(wsId)]);
  const since = Date.now() - 24 * 3600 * 1000;
  const live = defs.filter((d) => !d.deleted_at);
  const gone = defs.filter((d) => d.deleted_at && new Date(d.deleted_at).getTime() > since);
  const member = await db().from("contacts").select("id", { count: "exact", head: true }).eq("workspace_id", wsId).is("merged_into", null).is("deleted_at", null).not("external_id", "is", null);
  if (member.error) throw member.error;
  const [fc, tc] = await Promise.all([counts("contact_field_values", "field_id", live.map((d) => d.id)), counts("contact_tag_links", "tag_id", tags.map((x) => x.id))]);

  // 쓰기는 한 서버 액션으로 모은다. 권한 판정은 RPC 가 p_account 로 다시 한다.
  async function act(a: Act): Promise<{ error?: string }> {
    "use server";
    const c = await settingsCtx(ws, undefined, "settings/app/lead/fields");
    const w = c.workspace.id, me = c.account.id;
    try {
      switch (a.op) {
        case "fieldCreate": await ct.createField(me, w, { name: a.name, kind: a.kind, options: a.options }); break;
        case "fieldUpdate": await ct.updateField(me, w, a.id, { name: a.name, kind: a.kind, options: a.options }); break;
        case "fieldReorder": await ct.reorderFields(me, w, a.ids); break;
        case "fieldDelete": await ct.deleteField(me, w, a.id); break;
        case "fieldRestore": await ct.restoreField(me, w, a.id); break;
        case "tagCreate": await ct.createTag(me, w, a.name); break;
        case "tagUpdate": await ct.updateTag(me, w, a.id, { name: a.name, color: a.color }); break;
        case "tagMerge": await ct.mergeTags(me, w, a.from, a.into); break;
        case "tagDelete": await ct.deleteTag(me, w, a.id); break;
      }
    } catch (e) {
      const m = (e as Error).message;
      const key = m.startsWith("forbidden") ? "settings.cf.err.forbidden" : m === "name_taken" ? "settings.cf.err.nameTaken" : m === "kind_in_use" ? "settings.cf.err.kindInUse"
        : m === "invalid_name" ? "settings.cf.err.invalidName" : m.startsWith("invalid_value:options") ? "settings.cf.err.options" : m === "not_found" ? "settings.cf.err.notFound" : "settings.cf.err.failed";
      return { error: t(c.locale, key) };
    }
    revalidatePath(`/console/${ws}/settings/app/lead/fields`);
    return {};
  }

  return (
    <section>
      <h1 className="q-h1">{T("settings.app.lead.fields")}</h1><p className="q-muted">{T("settings.cf.lead")}</p>
      <ContactFields locale={ctx.locale} act={act} canFields={ctx.can("workspace.settings")} canTags={ctx.can("contact.edit")} memberCount={member.count ?? 0}
        fields={live.map((d) => ({ id: d.id, name: d.name, kind: d.kind, options: d.options ?? [], count: fc[d.id] ?? 0 }))}
        gone={gone.map((d) => ({ id: d.id, name: d.name }))}
        tags={tags.map((x) => ({ id: x.id, name: x.name, color: x.color, count: tc[x.id] ?? 0 }))} />
    </section>
  );
}
