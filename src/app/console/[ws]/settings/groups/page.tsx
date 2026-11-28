import Link from "next/link";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { AREA_LABEL, audit, done, settingsCtx, str } from "@/lib/settings";
import Icon from "@/components/console/Icon";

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
  const AREA_ORDER = ["conversation", "contact", "widget", "theme", "notification", "member", "workspace"];
  const sorted = [...areas].sort((a, b) => (AREA_ORDER.indexOf(a) + 99) % 99 - (AREA_ORDER.indexOf(b) + 99) % 99);
  return (
    <>
      <header className="q-head">
        <div>
          <h1>권한 그룹</h1>
        </div>
        <Link href={backTo(ws, "g=new")} className="q-btn outline" aria-current={sp.g === "new" ? "page" : undefined}><Icon name="plus" />그룹 만들기</Link>
      </header>
      {sp.ok === "1" && <p className="q-flash" role="status">저장했어요.</p>}
      {sp.ok === "deleted" && <p className="q-flash" role="status">삭제했어요.</p>}
      {sp.e && <p className="q-flash err" role="alert">{sp.e === "dup" ? "같은 이름의 그룹이 있어요. 다른 이름을 입력해 주세요." : "이름을 입력해 주세요."}</p>}

      <div className="q-split" style={{ paddingTop: sp.ok || sp.e ? 16 : 0 }}>
        <nav className="q-glist" aria-label="권한 그룹 목록">
          {glist.map((g) => (
            <Link key={g.id} href={backTo(ws, `g=${g.id}`)} className="q-gitem" aria-current={cur?.id === g.id ? "true" : undefined}>
              <b>{g.name}</b><small>권한 {keysOf.get(g.id)?.size ?? 0}개 · 멤버 {memberCount.get(g.id) ?? 0}명</small>
            </Link>
          ))}
          {sp.g === "new" && <span className="q-gitem" aria-current="true"><b>새 그룹</b></span>}
        </nav>

        <form action={save} key={cur?.id ?? "new"} style={{ flex: "1 1 520px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
          <input type="hidden" name="id" value={cur?.id ?? ""} />
          <div className="q-checks">
            <label className="q-field"><span className="lbl">그룹 이름</span><input className="q-input" name="name" defaultValue={cur?.name ?? ""} required maxLength={60} /></label>
            <label className="q-field"><span className="lbl">설명</span><input className="q-input" name="description" defaultValue={cur?.description ?? ""} maxLength={200} /></label>
          </div>
          <div className="q-checks">
            {sorted.map((a) => {
              const ps = plist.filter((p) => p.area === a);
              return (
                <fieldset key={a} className="q-fieldset">
                  <legend>{AREA_LABEL[a] ?? a} <span>{ps.filter((p) => selected.has(p.key)).length}/{ps.length}</span></legend>
                  {ps.map((p) => (
                    <label key={p.key} className="q-check perm">
                      <input type="checkbox" name="perm" value={p.key} defaultChecked={selected.has(p.key)} />
                      <span className="q-check-text"><span>{p.description}</span><code>{p.key}</code></span>
                    </label>
                  ))}
                </fieldset>
              );
            })}
          </div>
          <div className="q-actions">
            <button className="q-btn">{cur ? "저장" : "만들기"}</button>
            {cur && <button className="q-btn danger" formAction={remove} formNoValidate>그룹 삭제</button>}
            <span className="q-muted end q-num">저장된 권한 {selected.size}개 / 전체 {plist.length}개</span>
          </div>
          {cur && <p className="q-muted">그룹을 삭제하면 이 그룹의 멤버도 권한을 잃어요.</p>}
        </form>
      </div>
    </>
  );
}
