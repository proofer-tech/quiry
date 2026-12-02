import { db, must } from "@/lib/db";
import { normEmail, normPhone } from "@/lib/identity";

export type ContactEditIn = { name?: string | null; memo?: string | null; email?: string | null; phone?: string | null };

// 고객 이름, 메모, 대표 이메일, 대표 휴대폰을 고친다. 바뀐 칸 이름을 돌려주고 검증 실패는 error 코드로 돌려준다.
// 연락처가 여러 개면 가장 먼저 등록한 값(대표)만 바꾸고, 바뀐 값은 확인 안 됨으로 둔다. 빈 값은 대표 값을 지운다.
// ponytail: 대표 값만 다룬다. 여러 연락처 관리는 별도 화면이 필요하다
export async function editContact(ws: string, id: string, a: ContactEditIn): Promise<{ fields: string[] } | { error: "invalid_email" | "invalid_phone" | "duplicate" | "not_found" }> {
  const patch: Record<string, string | null> = {};
  if (a.name !== undefined) patch.name = a.name?.trim().slice(0, 100) || null;
  if (a.memo !== undefined) patch.memo = a.memo?.slice(0, 4000) || null;
  const idents: [("email" | "phone"), string | null][] = [];
  for (const k of ["email", "phone"] as const) {
    const raw = a[k];
    if (raw === undefined) continue;
    const v = raw?.trim() ? (k === "email" ? normEmail(raw) : normPhone(raw)) : null;
    if (raw?.trim() && !v) return { error: k === "email" ? "invalid_email" : "invalid_phone" };
    idents.push([k, v]);
  }
  if (Object.keys(patch).length) {
    if (!must(await db().from("contacts").update(patch).eq("id", id).eq("workspace_id", ws).select("id").maybeSingle())) return { error: "not_found" };
  } else if (!must(await db().from("contacts").select("id").eq("id", id).eq("workspace_id", ws).maybeSingle())) return { error: "not_found" };
  const fields = Object.keys(patch);
  for (const [kind, v] of idents) {
    const rows = must(await db().from("contact_identities").select("id,value").eq("contact_id", id).eq("kind", kind).order("created_at").order("id")) as { id: string; value: string }[];
    const cur = rows[0];
    if ((cur?.value ?? null) === v) continue;
    if (!v) { must(await db().from("contact_identities").delete().eq("id", cur.id)); }
    else if (rows.some((r) => r.value === v)) {
      // 이미 가진 다른 값이면 대표 자리의 값만 지워 그 값이 대표가 되게 한다
      must(await db().from("contact_identities").delete().eq("id", cur.id));
    } else if (cur) {
      const r = await db().from("contact_identities").update({ value: v, verified_at: null }).eq("id", cur.id);
      if (r.error) return r.error.code === "23505" ? { error: "duplicate" } : (() => { throw new Error(r.error.message); })();
    } else must(await db().from("contact_identities").insert({ workspace_id: ws, contact_id: id, kind, value: v, notify: kind === "email" }));
    fields.push(kind);
  }
  return { fields };
}
