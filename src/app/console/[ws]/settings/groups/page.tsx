import Link from "next/link";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { AREA_LABEL, audit, done, settingsCtx, str } from "@/lib/settings";

export const dynamic = "force-dynamic";

// 서버 액션은 함수를 클로저로 잡을 수 없어 모듈 수준에 둔다
const backTo = (ws: string, q: string) => `/console/${ws}/settings/groups?${q}`;

type Perm = { key: string; area: string; description: string };
type Group = { id: string; name: string; description: string | null };

export default async function Groups({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ g?: string; ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "permission_group.manage", "settings/groups");
  const W = ctx.workspace.id;

  const [perms, groups, items, links] = await Promise.all([
    db().from("permissions").select("key,area,description").order("key"),
    db().from("permission_groups").select("id,name,description").eq("workspace_id", W).order("created_at"),
    db().from("permission_group_items").select("group_id,permission_key, permission_groups!inner(workspace_id)").eq("permission_groups.workspace_id", W),
    db().from("membership_groups").select("group_id").eq("workspace_id", W),
  ]);
  const plist = must(perms) as Perm[];
  const glist = must(groups) as Group[];
  const keysOf = new Map<string, Set<string>>();
  for (const i of must(items) as { group_id: string; permission_key: string }[]) {
    if (!keysOf.has(i.group_id)) keysOf.set(i.group_id, new Set());
    keysOf.get(i.group_id)!.add(i.permission_key);
  }
  const memberCount = new Map<string, number>();
  for (const l of must(links) as { group_id: string }[]) memberCount.set(l.group_id, (memberCount.get(l.group_id) ?? 0) + 1);
  const cur = sp.g === "new" ? null : glist.find((g) => g.id === sp.g) ?? glist[0] ?? null;
  const areas = [...new Set(plist.map((p) => p.area))];

  async function save(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "permission_group.manage", "settings/groups");
    const id = str(f, "id", 40);
    const name = str(f, "name", 60), description = str(f, "description", 200) || null;
    if (!name) redirect(backTo(ws, `g=${id || "new"}&e=name`));
    const all = (must(await db().from("permissions").select("key")) as { key: string }[]).map((p) => p.key);
    const keys = f.getAll("perm").map(String).filter((k) => all.includes(k));
    let gid = id;
    if (gid) {
      const r = await db().from("permission_groups").update({ name, description }).eq("id", gid).eq("workspace_id", c.workspace.id).select("id").single();
      if (r.error) redirect(backTo(ws, `g=${gid}&e=dup`));
    } else {
      const r = await db().from("permission_groups").insert({ workspace_id: c.workspace.id, name, description }).select("id").single();
      if (r.error) redirect(backTo(ws, "g=new&e=dup"));
      gid = r.data!.id;
    }
    await db().from("permission_group_items").delete().eq("group_id", gid);
    if (keys.length) must(await db().from("permission_group_items").insert(keys.map((k) => ({ group_id: gid, permission_key: k }))).select("group_id"));
    await audit(c, id ? "permission_group.updated" : "permission_group.created", "permission_group", gid, { name, permission_keys: keys });
    done(ws, "groups");
    redirect(backTo(ws, `g=${gid}&ok=1`));
  }

  async function remove(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "permission_group.manage", "settings/groups");
    const id = str(f, "id", 40);
    const r = must(await db().from("permission_groups").delete().eq("id", id).eq("workspace_id", c.workspace.id).select("id,name")) as { name: string }[];
    if (r.length) await audit(c, "permission_group.deleted", "permission_group", id, { name: r[0].name });
    done(ws, "groups");
    redirect(backTo(ws, "ok=deleted"));
  }

  const selected = cur ? keysOf.get(cur.id) ?? new Set<string>() : new Set<string>();
  return (
    <>
      <h1>권한 그룹</h1>
      <p className="qs-desc">역할 대신 권한 키를 골라 묶은 그룹입니다. 구성원에게는 그룹을 여러 개 줄 수 있고 권한은 합쳐집니다. 그룹 할당은 구성원 화면에서 합니다.</p>
      <div className="qs-note">워크스페이스 소유자는 그룹과 관계없이 항상 모든 권한을 가집니다. 권한을 잘못 빼서 아무도 관리하지 못하게 되는 일을 막기 위해서입니다.</div>
      {sp.ok === "1" && <p className="qs-msg">저장했습니다. 해당 그룹 구성원에게 바로 적용됩니다.</p>}
      {sp.ok === "deleted" && <p className="qs-msg">삭제했습니다.</p>}
      {sp.e && <p className="qs-err">{sp.e === "dup" ? "같은 이름의 그룹이 있습니다." : "이름을 입력해 주세요."}</p>}

      <div className="qs-card">
        <div className="qs-row">
          {glist.map((g) => (
            <Link key={g.id} href={backTo(ws, `g=${g.id}`)} className={`qs-badge ${cur?.id === g.id ? "" : "muted"}`} style={{ textDecoration: "none" }}>
              {g.name} ({memberCount.get(g.id) ?? 0}명, {keysOf.get(g.id)?.size ?? 0}개 권한)
            </Link>
          ))}
          <Link href={backTo(ws, "g=new")} className={`qs-badge ${sp.g === "new" ? "" : "muted"}`} style={{ textDecoration: "none" }}>+ 새 그룹</Link>
        </div>
      </div>

      <form action={save} className="qs-card" key={cur?.id ?? "new"}>
        <input type="hidden" name="id" value={cur?.id ?? ""} />
        <div className="qs-row">
          <div className="qs-field" style={{ flex: 1 }}><label>이름</label><input className="qs-input" name="name" defaultValue={cur?.name ?? ""} required maxLength={60} /></div>
          <div className="qs-field" style={{ flex: 2 }}><label>설명</label><input className="qs-input" name="description" defaultValue={cur?.description ?? ""} maxLength={200} /></div>
        </div>
        {areas.map((a) => (
          <div key={a}>
            <div className="qs-area">{AREA_LABEL[a] ?? a}</div>
            <div className="qs-checks">
              {plist.filter((p) => p.area === a).map((p) => (
                <label key={p.key} className="qs-check">
                  <input type="checkbox" name="perm" value={p.key} defaultChecked={selected.has(p.key)} />
                  <span>{p.description}<small>{p.key}</small></span>
                </label>
              ))}
            </div>
          </div>
        ))}
        <div className="qs-row" style={{ marginTop: 16 }}>
          <button className="qs-btn">{cur ? "저장" : "만들기"}</button>
        </div>
      </form>
      {cur && (
        <form action={remove}>
          <input type="hidden" name="id" value={cur.id} />
          <button className="qs-btn danger">이 그룹 삭제(구성원에게서도 빠짐)</button>
        </form>
      )}
    </>
  );
}
