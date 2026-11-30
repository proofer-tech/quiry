// 채널톡 무료 플랜 화면 수집 JSON(2026-11-26 형식)을 현재 스키마(contacts, conversations, messages)에 바로 넣는다.
// 사용: node --env-file=.env.local scripts/import-channeltalk.mjs --workspace <slug> --site <위젯 key> <chats.json> <contacts.json> [--dry-run]
// - 옮긴 문의는 status=closed, source=channeltalk(콘솔에 "채널톡에서 이관" 표시)다.
// - 테이블에 직접 넣고 events 를 만들지 않는다. 알림(메일, 문자, 웹훅)은 events 를 따라 나가므로 고객에게 아무것도 가지 않는다.
// - 행마다 (workspace_id, source, source_id) 안정 키로 넣고 이미 있으면 건드리지 않아 같은 파일을 다시 돌려도 행이 늘지 않는다.
// - 서버 전용 키는 SUPABASE_URL, SUPABASE_SECRET_KEY 환경변수로만 읽고 출력하지 않는다.
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { restoreLines } from "./channeltalk-lines.mjs";

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const DRY = argv.includes("--dry-run");
const WS = flag("--workspace"), SITE = flag("--site");
const files = argv.filter((a, i) => !a.startsWith("--") && !["--workspace", "--site"].includes(argv[i - 1]));
const [chatsPath, contactsPath] = files;
if (!WS || !SITE || !chatsPath || !contactsPath) {
  console.error("usage: import-channeltalk.mjs --workspace <slug> --site <위젯 key> <chats.json> <contacts.json> [--dry-run]");
  process.exit(1);
}
for (const k of ["SUPABASE_URL", "SUPABASE_SECRET_KEY"]) if (!process.env[k]) { console.error(`환경변수 ${k} 가 없습니다`); process.exit(1); }
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const S = "channeltalk";
const none = (v) => (v && v !== "없음" ? v : null);
const ok = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
// "2026-10-13 03:42 PM" (KST) -> ISO
function kst(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) ([AP]M)$/.exec(s ?? "");
  if (!m) return null;
  let h = Number(m[4]) % 12;
  if (m[6] === "PM") h += 12;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], h - 9, +m[5])).toISOString();
}
// 목록 카드 날짜: "5시간", "11-10", "2025-02-18"
function cardDate(token, fallbackYear) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(token)) return new Date(`${token}T12:00:00+09:00`).toISOString();
  if (/^\d{2}-\d{2}$/.test(token)) return new Date(`${fallbackYear}-${token}T12:00:00+09:00`).toISOString();
  return null;
}
// 전문 화면 첫 줄: "2026년 11월 10일" 또는 "오늘"
function paneDate(text) {
  const m = /(\d{4})년 (\d{1,2})월 (\d{1,2})일/.exec(text ?? "");
  if (m) return new Date(`${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}T12:00:00+09:00`).toISOString();
  return null;
}


const ws = ok(await sb.from("workspaces").select("id").eq("slug", WS).is("deleted_at", null).maybeSingle());
if (!ws) { console.error(`워크스페이스 ${WS} 를 찾지 못했습니다`); process.exit(1); }
const widget = ok(await sb.from("widgets").select("id").eq("workspace_id", ws.id).eq("key", SITE).maybeSingle());
if (!widget) { console.error(`사이트 ${SITE} 를 워크스페이스 ${WS} 에서 찾지 못했습니다`); process.exit(1); }

const chats = JSON.parse(await readFile(chatsPath, "utf8")).chats;
const contacts = JSON.parse(await readFile(contactsPath, "utf8")).contacts;
const keyOfChat = (ch) => none(ch.member_id) ?? (none(ch.email) ? `email:${ch.email}` : `chat:${ch.channeltalk_id}`);

// 1) 고객: 연락처 목록 + 대화에만 있는 사람. 같은 source_id 는 하나로 합친다
const people = new Map();
for (const c of contacts) {
  const id = none(c.memberId) ?? `email:${c["profile.email"]}`;
  people.set(id, { source_id: id, email: none(c["profile.email"]), name: none(c["profile.name"]), mobile: none(c["profile.mobileNumber"]), raw: c });
}
for (const ch of chats) {
  const id = keyOfChat(ch);
  if (!people.has(id)) people.set(id, { source_id: id, email: none(ch.email), name: none(ch.name), mobile: null, raw: { from_chat: ch.channeltalk_id } });
}

// 2) 대화와 메시지 행을 메모리에서 만든다
const convs = [], msgs = [];
for (const ch of chats) {
  const lines = (ch.list_card ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
  // 카드: [이름, 이름, (담당자)?, 날짜, ...마지막 메시지]
  const dIdx = lines.findIndex((l, i) => i >= 1 && /^\d{2}-\d{2}$|^\d{4}-\d{2}-\d{2}$|시간$|분$/.test(l));
  const lastText = (dIdx >= 0 ? lines.slice(dIdx + 1) : lines.slice(2)).join("\n");
  const openedAt = kst(ch.opened_at) ?? paneDate(ch.pane_text) ?? new Date().toISOString();
  const lastAt = (dIdx >= 0 && cardDate(lines[dIdx], openedAt.slice(0, 4))) || openedAt;
  const fromOp = /^Me:\s*/.test(lastText);
  const last = lastText ? (restoreLines(lastText.replace(/^Me:\s*/, ""), ch.pane_text) ?? lastText.replace(/^Me:\s*/, "")).slice(0, 8000) : "";
  const lastMessageAt = lastAt > openedAt ? lastAt : openedAt;
  convs.push({
    workspace_id: ws.id, widget_id: widget.id, source: S, source_id: ch.channeltalk_id, contact_key: keyOfChat(ch),
    page_url: ch.page_url ?? null, status: "closed", has_full_history: !!ch.full_messages,
    created_at: openedAt, last_message_at: lastMessageAt,
    last_message_preview: last ? last.slice(0, 120) : null, last_message_sender: last ? (fromOp ? "operator" : "contact") : null,
    contact_unread_count: 0, operator_unread_count: 0,
    raw: { ...ch, pane_text: undefined },
  });
  if (ch.full_messages && ch.pane_text?.trim()) {
    msgs.push({ conv: ch.channeltalk_id, source_id: `${ch.channeltalk_id}:transcript`, sender_type: "system",
      body: `[채널톡 대화 원문, 화면에서 옮김]\n\n${ch.pane_text.trim()}`.slice(0, 8000), created_at: openedAt });
  }
  if (last) msgs.push({ conv: ch.channeltalk_id, source_id: `${ch.channeltalk_id}:last`, sender_type: fromOp ? "operator" : "contact", body: last, created_at: lastMessageAt });
}

console.log(`${DRY ? "[dry-run] " : ""}workspace=${WS} site=${SITE} 문의 ${convs.length}, 고객 ${people.size}, 메시지 ${msgs.length}`);
if (DRY) process.exit(0);

// 이미 있는 행은 건드리지 않고(ignoreDuplicates), 키로 다시 읽어 id 를 얻는다
const CH = 200;
const chunks = (a) => Array.from({ length: Math.ceil(a.length / CH) }, (_, i) => a.slice(i * CH, (i + 1) * CH));
async function put(table, rows, conflict) {
  for (const part of chunks(rows)) ok(await sb.from(table).upsert(part, { onConflict: conflict, ignoreDuplicates: true }));
}
async function ids(table, sourceIds) {
  const m = new Map();
  for (const part of chunks(sourceIds)) {
    for (const r of ok(await sb.from(table).select("id,source_id").eq("workspace_id", ws.id).eq("source", S).in("source_id", part))) m.set(r.source_id, r.id);
  }
  return m;
}
const KEY = "workspace_id,source,source_id";

await put("contacts", [...people.values()].map((p) => ({ workspace_id: ws.id, source: S, source_id: p.source_id, name: p.name, raw: p.raw })), KEY);
const contactId = await ids("contacts", [...people.keys()]);

const identities = [];
for (const p of people.values()) {
  const cid = contactId.get(p.source_id);
  if (p.email) identities.push({ workspace_id: ws.id, contact_id: cid, kind: "email", value: p.email.trim().toLowerCase() });
  if (p.mobile) identities.push({ workspace_id: ws.id, contact_id: cid, kind: "phone", value: p.mobile.trim() });
}
await put("contact_identities", identities, "workspace_id,kind,value,contact_id");

await put("conversations", convs.map(({ contact_key, ...c }) => ({ ...c, contact_id: contactId.get(contact_key) })), KEY);
const convId = await ids("conversations", convs.map((c) => c.source_id));

await put("messages", msgs.map(({ conv, ...m }) => ({ ...m, workspace_id: ws.id, source: S, conversation_id: convId.get(conv), kind: "message" })), KEY);
console.log(`done: 고객 ${contactId.size}, 문의 ${convId.size}, 메시지 ${msgs.length}`);
