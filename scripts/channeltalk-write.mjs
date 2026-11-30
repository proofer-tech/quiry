// { people, convs, msgs } 를 (workspace_id, source, source_id) 키로 넣는다. 이미 있는 행은 건드리지 않는다.
const S = "channeltalk", KEY = "workspace_id,source,source_id", CH = 200;
const ok = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
const chunks = (a) => Array.from({ length: Math.ceil(a.length / CH) }, (_, i) => a.slice(i * CH, (i + 1) * CH));

export async function writeAll(sb, ws, widget, { people, convs, msgs }) {
  const put = async (table, rows, conflict) => { for (const p of chunks(rows)) ok(await sb.from(table).upsert(p, { onConflict: conflict, ignoreDuplicates: true })); };
  const ids = async (table, sourceIds) => {
    const m = new Map();
    for (const p of chunks(sourceIds)) for (const r of ok(await sb.from(table).select("id,source_id").eq("workspace_id", ws.id).eq("source", S).in("source_id", p))) m.set(r.source_id, r.id);
    return m;
  };
  await put("contacts", [...people.values()].map((p) => ({ workspace_id: ws.id, source: S, source_id: p.source_id, name: p.name, raw: p.raw })), KEY);
  const contactId = await ids("contacts", [...people.keys()]);
  const identities = [];
  for (const p of people.values()) {
    const cid = contactId.get(p.source_id);
    if (p.email) identities.push({ workspace_id: ws.id, contact_id: cid, kind: "email", value: p.email.trim().toLowerCase() });
    if (p.mobile) identities.push({ workspace_id: ws.id, contact_id: cid, kind: "phone", value: p.mobile.trim() });
  }
  await put("contact_identities", identities, "workspace_id,kind,value,contact_id");
  await put("conversations", convs.map(({ contact_key, ...c }) => ({ ...c, workspace_id: ws.id, widget_id: widget.id, source: S, contact_id: contactId.get(contact_key) })), KEY);
  const convId = await ids("conversations", convs.map((c) => c.source_id));
  await put("messages", msgs.map(({ conv, ...m }) => ({ ...m, workspace_id: ws.id, source: S, conversation_id: convId.get(conv), kind: "message" })), KEY);
  return { contacts: contactId.size, convs: convId.size, msgs: msgs.length };
}
