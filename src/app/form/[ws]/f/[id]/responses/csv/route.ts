import { NextResponse } from "next/server";
import { requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { db, must } from "@/lib/db";
import { contactScope, identitiesOf, labelOf } from "@/lib/console-data";
import { csvCell } from "@/lib/import-csv";
import { REPLIES, STATES, kstDay, matches, parseFilter, show } from "@/lib/forms-filter";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const BATCH = 500;
type Row = { id: string; answers: Record<string, unknown> | null; submitted_at: string; conversation_id: string | null; contact_id: string | null; contact_verified: boolean };

// 응답 CSV. 파일을 만들지 않고 DB 에서 500줄씩 범위로 읽어 바로 흘려 보낸다(전체를 메모리에 올리지 않는다).
// 응답 표와 같은 파서와 판정(parseFilter, matches, q 검색)으로 거른다. 열: 질문 키 순서, 제출 시각, 대화 상태, quiry 고객. 앞에 BOM 을 붙여 엑셀에서 한글이 깨지지 않게 한다.
export async function GET(req: Request, { params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const wsId = ctx.workspace.id;
  const f = must(await db().from("forms").select("id,widget_id").eq("id", id).eq("workspace_id", wsId).maybeSingle()) as { id: string; widget_id: string } | null;
  if (!f) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!(await canSite(ctx, "form.response.read", f.widget_id))) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const sp = new URL(req.url).searchParams;
  const flt = parseFilter({ all: (k) => sp.getAll(k), keys: () => [...sp.keys()] });
  const q = (sp.get("q") ?? "").trim().toLowerCase();
  const questions = must(await db().from("form_questions").select("key").eq("form_id", f.id).order("position")) as { key: string }[];
  const cs = await contactScope(ctx);
  const enc = new TextEncoder();
  const line = (cells: unknown[]) => enc.encode(cells.map(csvCell).join(",") + "\r\n");
  const submitted = (iso: string) => `${kstDay(iso)} ${new Date(new Date(iso).getTime() + 9 * 3_600_000).toISOString().slice(11, 19)}`;

  let from = 0, head = true;
  const stream = new ReadableStream<Uint8Array>({
    async pull(c) {
      if (head) { head = false; c.enqueue(enc.encode("﻿")); c.enqueue(line([...questions.map((k) => k.key), "제출 시각", "대화 상태", "답장", "quiry 고객"])); return; }
      const rows = must(await db().from("form_responses").select("id,answers,submitted_at,conversation_id,contact_id,contact_verified").eq("form_id", f.id).eq("draft", false).order("submitted_at", { ascending: false }).order("id").range(from, from + BATCH - 1)) as Row[];
      from += BATCH;
      if (!rows.length) return c.close();
      const cids = [...new Set(rows.flatMap((r) => (r.conversation_id ? [r.conversation_id] : [])))];
      const conv = new Map<string, { status: string; last_message_sender: string | null }>();
      if (cids.length) for (const x of must(await db().from("conversations").select("id,status,last_message_sender").eq("workspace_id", wsId).in("id", cids)) as { id: string; status: string; last_message_sender: string | null }[]) conv.set(x.id, x);
      const code = (cid: string | null) => { const x = cid ? conv.get(cid) : null; return !x ? "" : x.status; };
      const rep = (cid: string | null) => { const x = cid ? conv.get(cid) : null; return !x ? "" : x.last_message_sender === "contact" ? "need" : "done"; };
      const kept = rows.filter((r) => matches({ answers: r.answers ?? {}, submitted_at: r.submitted_at, state: code(r.conversation_id), reply: rep(r.conversation_id), linked: !!r.contact_id && r.contact_verified }, flt)
        && (!q || Object.values(r.answers ?? {}).some((v) => show(v).toLowerCase().includes(q))));
      const pids = [...new Set(kept.flatMap((r) => (r.contact_id && r.contact_verified ? [r.contact_id] : [])))];
      const names = new Map<string, string>();
      if (pids.length) {
        const cr = must(await db().from("contacts").select("id,name,locked_at").eq("workspace_id", wsId).in("id", pids)) as { id: string; name: string | null; locked_at: string | null }[];
        const ids = await identitiesOf(ctx, cr.map((x) => x.id));
        for (const x of cr) if (!x.locked_at && (!cs || cs.has(x.id))) names.set(x.id, labelOf(x.name, ids.get(x.id), ctx.locale));
      }
      for (const r of kept) c.enqueue(line([...questions.map((k) => show(r.answers?.[k.key])), submitted(r.submitted_at), STATES.find(([s]) => s === code(r.conversation_id))?.[1] ?? "", REPLIES.find(([s]) => s === rep(r.conversation_id))?.[1] ?? "", (r.contact_id && r.contact_verified && names.get(r.contact_id)) || ""]));
      if (rows.length < BATCH) c.close();
      else if (!kept.length) c.enqueue(new Uint8Array(0)); // 걸러져 아무것도 안 나가도 다음 pull 이 이어지게
    },
  });
  return new Response(stream, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${ctx.workspace.slug}-responses-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
}
