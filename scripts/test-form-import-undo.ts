// 가져온 설문의 웹훅 건너뛰기, 되돌리기, 목록 값(formImports), 설문 한도(formQuota) 시험(티켓 b4f0c018).
// 웹훅 검사는 DB 가 필요 없다. 나머지는 로컬 QA DB(README "로컬 QA DB")에 자기 워크스페이스를 만들어 쓰고 지운다. DB 가 꺼져 있으면 SKIP.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-form-import-undo.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const sh = (cmd: string, args: string[], o: { cwd?: string; input?: string } = {}) => execFileSync(cmd, args, { ...o, encoding: "utf8", stdio: "pipe" });

async function local(): Promise<{ api: string; key: string; dbUrl: string } | null> {
  try {
    const env = sh("supabase", ["status", "-o", "env"], { cwd: process.env.QA_DIR || "/tmp/quiry-qa" });
    const get = (k: string) => env.match(new RegExp(`^${k}="(.*)"$`, "m"))?.[1] ?? "";
    const key = get("SECRET_KEY"), dbUrl = get("DB_URL");
    for (const api of [process.env.QA_API_URL, get("API_URL"), "http://127.0.0.1:54421"]) {
      if (!api || !/^http:\/\/(127\.0\.0\.1|localhost):/.test(api)) continue;
      const r = await fetch(`${api}/rest/v1/imports?select=id&limit=1`, { headers: { apikey: key, authorization: `Bearer ${key}` } }).catch(() => null);
      if (r?.ok && /@(127\.0\.0\.1|localhost):/.test(dbUrl)) return { api, key, dbUrl };
    }
  } catch { /* 스택이 없다 */ }
  return null;
}

(async () => {
  // 웹훅: 가져오고 되돌릴 때의 설문 이벤트는 DB 를 읽기 전에 끝난다
  process.env.SUPABASE_URL = "http://127.0.0.1:1"; process.env.SUPABASE_SECRET_KEY = "x";
  const { onFormEvent } = await import("../src/lib/notify/operator");
  for (const type of ["form.created", "form.deleted"])
    assert.equal((await onFormEvent({ id: 1, workspace_id: "w", type, aggregate_id: "f", payload: { imported: true, form_id: "f" } } as never)).result, "ignored", `${type} 은 웹훅이 없다`);

  const q = await local();
  if (!q) { console.log("SKIP test-form-import-undo: 로컬 QA DB 가 꺼져 있어요(웹훅 검사만 통과)"); return; }
  process.env.SUPABASE_URL = q.api; process.env.SUPABASE_SECRET_KEY = q.key;
  const { db, must } = await import("../src/lib/db");
  const { formOp, formImportUndo } = await import("../src/lib/form-ops");
  const { formImports, formQuota } = await import("../src/lib/forms-data");
  const sql = (s: string) => sh("psql", [q.dbUrl, "-qAt", "-v", "ON_ERROR_STOP=1"], { input: s }).trim();
  if (sql("select to_regprocedure('public.cmd_form_import(uuid,uuid,text,jsonb,uuid,uuid,text,text,jsonb)')") === "") { console.log("SKIP test-form-import-undo: QA DB 에 20261228120000 이 없어요"); return; }

  const ws = randomUUID(), site = randomUUID(), acc = randomUUID(), tag = ws.slice(0, 8);
  const ctx = { account: { id: acc }, locale: "ko", isOwner: true, permissions: new Set<string>(), can: () => true, workspace: { id: ws, slug: `qa-b4f0-${tag}` } } as never;
  try {
    sql(`insert into auth.users (id, email) values ('${acc}', 'b4f0-${tag}@example.com');
      insert into accounts (id, email) values ('${acc}', 'b4f0-${tag}@example.com') on conflict (id) do nothing;
      insert into workspaces (id, slug, name, plan, owner_account_id) values ('${ws}', 'qa-b4f0-${tag}', 'qa b4f0c018', 'free', '${acc}');
      insert into memberships (workspace_id, account_id, status) values ('${ws}', '${acc}', 'active');
      insert into widgets (id, workspace_id, key, name, allowed_origins) values ('${site}', '${ws}', 'b4f0${tag}', 'qa', '{}');`);
    assert.deepEqual(await formQuota(ws), { limit: 1, used: 0, blocked: false });
    const make = async () => {
      const r = await formOp(ctx, "form-import", { site_id: site, title: "가져온 설문", file: "q.csv", questions: [{ key: "name", kind: "name", label: "이름", required: true, hidden: false, options: [], help_text: "" }] });
      assert.equal(r!.status, 200, JSON.stringify(r!.body));
      return r!.body as { form_id: string; import_id: string };
    };
    const a = await make();
    assert.equal((await formOp(ctx, "form-import", { site_id: site, title: "x", questions: [] }))!.status, 403, "Free 한도");
    assert.deepEqual(await formQuota(ws), { limit: 1, used: 1, blocked: true });
    assert.deepEqual(await formImports(ctx, [{ id: a.form_id, n: 0 }]), { fresh: [a.form_id], undo: { import_id: a.import_id, form_id: a.form_id } });
    // 보관해도 한도에 세고 되돌릴 수 있다
    must(await db().from("forms").update({ status: "archived" }).eq("id", a.form_id));
    assert.equal((await formQuota(ws)).used, 1);
    assert.ok((await formImports(ctx, [{ id: a.form_id, n: 0 }])).undo);
    // 고치면 메뉴 값이 비고 이유가 온다. 24시간 안이고 응답이 없으면 표시는 남는다
    must(await db().from("forms").update({ title: "고친 이름" }).eq("id", a.form_id));
    assert.deepEqual(await formImports(ctx, [{ id: a.form_id, n: 0 }]), { fresh: [a.form_id], undo: null });
    const no = await formImportUndo(ctx, a.import_id);
    assert.equal(no.status, 409); assert.equal((no.body as { error: string }).error, "form_edited");
    must(await db().from("forms").update({ title: "가져온 설문" }).eq("id", a.form_id));
    assert.equal((await formImportUndo(ctx, a.import_id)).status, 200);
    assert.equal((must(await db().from("forms").select("id").eq("workspace_id", ws)) as unknown[]).length, 0);
    assert.equal(((await formImportUndo(ctx, a.import_id)).body as { error: string }).error, "undo_done");
    const ev = must(await db().from("events").select("type,payload").eq("workspace_id", ws).in("type", ["form.created", "form.deleted", "import.applied", "import.undone"]).order("id")) as { type: string; payload: { imported?: boolean } }[];
    assert.deepEqual(ev.map((e) => e.type), ["form.created", "import.applied", "form.deleted", "import.undone"], "이벤트는 한 번씩");
    assert.ok(ev.filter((e) => e.type.startsWith("form.")).every((e) => e.payload.imported === true));
  } finally {
    try { sql(`delete from forms where workspace_id = '${ws}'; delete from imports where workspace_id = '${ws}'; delete from workspaces where id = '${ws}'; delete from accounts where id = '${acc}'; delete from auth.users where id = '${acc}';`); }
    catch (e) { console.log("정리 실패(QA 워크스페이스 qa-b4f0-%s 가 남아요): %s", tag, String((e as { stderr?: string }).stderr ?? e).slice(0, 300)); }
  }
  console.log("test-form-import-undo ok");
})().catch((e) => { console.error(e); process.exit(1); });
