import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { db, getWorkerSecret, must, rpc, type EventRow } from "@/lib/db";
import { eventHandlers, jobHandlers } from "@/lib/handlers";
import "@/lib/handlers/register";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VT = 30; // 가시성 타임아웃(초): 처리 중 실패하면 이 시간 뒤 다시 보인다
const MAX_TRIES = 5;
const BUDGET_MS = 45_000;

type QMsg = { msg_id: number; read_ct: number; message: Record<string, unknown> };

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

async function drain(queue: "events" | "jobs", started: number, log: string[]) {
  let n = 0;
  while (Date.now() - started < BUDGET_MS) {
    const batch = await rpc<QMsg[]>("q_read", { p_queue: queue, p_vt: VT, p_qty: 10 });
    if (!batch.length) break;
    for (const m of batch) {
      try {
        if (queue === "events") {
          const ev = must(await db().from("events").select("*").eq("id", m.message.event_id).maybeSingle()) as EventRow | null;
          if (ev) {
            for (const h of eventHandlers) {
              if (h.on === "*" || h.on.includes(ev.type)) await h.handle(ev);
            }
          }
        } else {
          const h = jobHandlers.find((j) => j.kind === m.message.kind);
          if (h) await h.handle(m.message);
        }
        await rpc("q_delete", { p_queue: queue, p_msg_id: m.msg_id });
        n++;
      } catch (e) {
        log.push(`${queue}#${m.msg_id} ${(e as Error).message}`);
        if (m.read_ct >= MAX_TRIES) await rpc("q_archive", { p_queue: queue, p_msg_id: m.msg_id });
      }
    }
  }
  return n;
}

export async function POST(req: Request) {
  const got = req.headers.get("x-quiry-worker") ?? "";
  if (!same(got, await getWorkerSecret())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const started = Date.now();
  const log: string[] = [];
  const events = await drain("events", started, log);
  const jobs = await drain("jobs", started, log);
  if (log.length) console.error("[worker]", log.join("\n"));
  return NextResponse.json({ events, jobs, errors: log.length });
}
