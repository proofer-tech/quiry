"use client";
import { useState } from "react";
import { zipWriter } from "@/lib/zip";
import { pickLocale, t } from "@/lib/i18n";

// 데이터 내보내기(JSON) 버튼. 받는 동안 비활성.
// Free: 시작(POST) 뒤 조각을 하나씩 차례로 받아 JSON 파일 하나로 저장한다. 하루 1회라 이미 시작했으면(429) 그 내보내기를 이어 받는다.
// Business: 시작 응답이 zip 스트림이다. 중간에 끊기면 같은 내보내기의 조각과 첨부 원본을 하나씩 받아 같은 zip 을 만든다.
// ponytail: 진행 표시와 실패 안내 문구는 캔버스 확정 뒤 별도 티켓. 지금은 실패하면 버튼만 다시 켜진다.
type Data = Record<"contacts" | "identities" | "conversations" | "messages", Record<string, unknown>[]>;
const KEYS = ["contacts", "identities", "conversations", "messages"] as const;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function retry(url: string): Promise<Response> {
  for (let i = 1; ; i++) {
    let r: Response | null = null;
    try { r = await fetch(url, { cache: "no-store" }); } catch { /* 끊김: 같은 주소로 다시 */ }
    if (r?.ok) return r;
    if (r && r.status !== 409 && r.status < 500) throw new Error(`export ${r.status}`);
    if (i >= (r?.status === 409 ? 20 : 8)) throw new Error("export retry"); // 409 는 서버가 죽은 조각을 70초 뒤 풀어 줄 때까지 기다린다
    await wait(r?.status === 409 ? 5000 : 1000 * i); // 409: 같은 내보내기의 조각이 아직 진행 중
  }
}

async function zipComplete(b: Blob) {
  const t = new Uint8Array(await b.slice(-22).arrayBuffer());
  return t.length === 22 && t[0] === 0x50 && t[1] === 0x4b && t[2] === 5 && t[3] === 6;
}

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

// apps: 고른 앱의 데이터만 파일에 담는다(inquiry=대화와 메시지, lead=고객). 없으면 전부.
// ponytail: 고른 앱만 담는 일은 받은 조각을 거르는 방식이다. 서버가 앱별로 쪼개 주면 그때 서버에서 거른다
const APP_KEYS: Record<string, readonly string[]> = { inquiry: ["conversations", "messages"], lead: ["contacts", "identities", "tags", "field_defs", "consent_items", "consent_texts", "consent_events", "consents"] };
export function ExportButton({ ws, name, label, className = "q-btn outline", apps, disabled }: { ws: string; name: string; label: string; className?: string; apps?: string[]; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const base = `/api/console/${ws}/export`;
  const want = apps ? new Set(apps.flatMap((a) => APP_KEYS[a] ?? [])) : null;
  const file = (ext: string) => `${ws}-export-${new Date().toISOString().slice(0, 10)}.${ext}`;

  // 조각을 1번부터 하나씩 받는다. 실패한 조각은 같은 번호(서버가 같은 커서)로 다시 받는다.
  async function chunks(id: string) {
    const data: Data = { contacts: [], identities: [], conversations: [], messages: [] };
    let exportedAt = "";
    for (let n = 1; ; n++) {
      const c = await (await retry(`${base}?id=${id}&chunk=${n}`)).json() as { key: (typeof KEYS)[number]; rows: Record<string, unknown>[]; done: boolean; exported_at: string };
      if (!want || want.has(c.key)) (data[c.key] ??= []).push(...c.rows);
      exportedAt = c.exported_at;
      if (c.done) break;
    }
    return { json: JSON.stringify({ workspace: { slug: ws, name }, exported_at: exportedAt, ...data }, null, 1), data };
  }

  // Business 이어 받기: export.json 과 첨부 원본을 하나씩 받아 서버 스트림과 같은 구조의 zip 으로 만든다
  async function zipResume(id: string) {
    const { json, data } = await chunks(id);
    const z = zipWriter(), parts: BlobPart[] = [];
    parts.push(z.begin("export.json"), z.data(new TextEncoder().encode(json)), z.end());
    for (const m of data.messages) for (const a of (Array.isArray(m.attachments) ? m.attachments : []) as { path?: string; zip_path?: string }[]) {
      if (!a.path || !a.zip_path) continue;
      const r = await retry(`${base}?id=${id}&file=${encodeURIComponent(a.path)}`).catch(() => null);
      if (!r) continue; // 저장소에서 지워진 파일은 서버 스트림처럼 건너뛴다
      parts.push(z.begin(a.zip_path), z.data(new Uint8Array(await r.arrayBuffer())), z.end());
    }
    parts.push(z.finish());
    save(new Blob(parts, { type: "application/zip" }), file("zip"));
  }

  async function run() {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(base, { method: "POST" });
      // 크레딧이 0 이면 Business 의 한 번에 내려받기는 시작 전에 막힌다(서버가 402 credit_exhausted). 충전하면 바로 받을 수 있다
      if (r.status === 402) { setMsg(t(pickLocale(document.documentElement.lang), "credit.exhausted.err")); return; }
      if (r.headers.get("x-export-mode") === "stream") {
        const id = r.headers.get("x-export-id") ?? "";
        if (want) { await r.body?.cancel().catch(() => {}); await zipResume(id); return; } // 앱을 골랐으면 서버 스트림 대신 조각으로 받아 거른다
        let blob: Blob | null = null;
        try { blob = await r.blob(); } catch { /* 스트림이 끊겼다 */ }
        // 서버가 중간에 오류로 닫아도 응답이 정상 종료처럼 보일 수 있어 zip 끝 레코드(PK 05 06)로 끝까지 받았는지 본다
        if (blob && !(await zipComplete(blob))) blob = null;
        if (blob) save(blob, file("zip")); else await zipResume(id);
        return;
      }
      const j = await r.json() as { id?: string; error?: string };
      if (!j.id || (!r.ok && j.error !== "daily_limit")) throw new Error(`export ${r.status}`);
      save(new Blob([(await chunks(j.id)).json], { type: "application/json" }), file("json"));
    } catch (e) {
      console.error(e);
    } finally {
      setBusy(false);
    }
  }

  return <><button type="button" className={className} disabled={busy || disabled} aria-busy={busy} onClick={run}>{label}</button>{msg && <span className="q-err" role="alert">{msg}</span>}</>;
}
