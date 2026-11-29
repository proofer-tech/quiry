// 채널톡 화면에서 수집한 JSON(2026-11-26)을 quiry DB 로 옮긴다.
// 사용: node --env-file=.env.local scripts/import-channeltalk.mjs <chats.json> <contacts.json> [--dry]
// 같은 파일을 여러 번 돌려도 (source, source_id) upsert 라 중복이 생기지 않는다.
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { restoreLines } from "./channeltalk-lines.mjs";

const [chatsPath, contactsPath] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const DRY = process.argv.includes("--dry");
if (!chatsPath || !contactsPath) {
  console.error("usage: import-channeltalk.mjs <chats.json> <contacts.json> [--dry]");
  process.exit(1);
}
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const S = "channeltalk";
const none = (v) => (v && v !== "없음" ? v : null);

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

const chats = JSON.parse(await readFile(chatsPath, "utf8")).chats;
const contacts = JSON.parse(await readFile(contactsPath, "utf8")).contacts;

// 1) 연락처
const contactRows = contacts.map((c) => ({
  source: S,
  source_id: none(c.memberId) ?? `email:${c["profile.email"]}`,
  email: none(c["profile.email"]),
  name: none(c["profile.name"]),
  mobile: none(c["profile.mobileNumber"]),
  raw: c,
}));
// 같은 source_id 중복 제거(채널톡 연락처 목록에 같은 사람이 두 번 보인 경우)
const uniq = [...new Map(contactRows.map((r) => [r.source_id, r])).values()];

// 대화에만 있고 연락처 목록에 없는 사람도 만든다
for (const ch of chats) {
  const id = none(ch.member_id) ?? (none(ch.email) ? `email:${ch.email}` : `chat:${ch.channeltalk_id}`);
  if (!uniq.some((u) => u.source_id === id)) {
    uniq.push({ source: S, source_id: id, email: none(ch.email), name: none(ch.name), mobile: null, raw: { from_chat: ch.channeltalk_id } });
  }
}

console.log(`contacts: ${uniq.length}, chats: ${chats.length}`);
if (DRY) process.exit(0);

const up = await sb.from("contacts").upsert(uniq, { onConflict: "source,source_id" }).select("id,source_id");
if (up.error) throw up.error;
const contactId = new Map(up.data.map((r) => [r.source_id, r.id]));

// 2) 대화와 메시지
let msgCount = 0;
for (const ch of chats) {
  const cid = contactId.get(none(ch.member_id) ?? (none(ch.email) ? `email:${ch.email}` : `chat:${ch.channeltalk_id}`));
  const lines = (ch.list_card ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
  // 카드: [이름, 이름, (담당자)?, 날짜, ...마지막 메시지]
  const dIdx = lines.findIndex((l, i) => i >= 1 && (/^\d{2}-\d{2}$|^\d{4}-\d{2}-\d{2}$|시간$|분$/.test(l)));
  const lastText = (dIdx >= 0 ? lines.slice(dIdx + 1) : lines.slice(2)).join("\n");
  const openedAt = kst(ch.opened_at) ?? paneDate(ch.pane_text) ?? new Date().toISOString();
  const year = openedAt.slice(0, 4);
  const lastAt = (dIdx >= 0 && cardDate(lines[dIdx], year)) || openedAt;

  const conv = {
    source: S,
    source_id: ch.channeltalk_id,
    contact_id: cid,
    site: siteOf(ch.page_url),
    page_url: ch.page_url,
    status: ch.state === "open" ? "open" : "closed",
    unread: false,
    has_full_history: !!ch.full_messages,
    created_at: openedAt,
    last_message_at: lastAt > openedAt ? lastAt : openedAt,
    raw: { ...ch, pane_text: undefined },
  };
  const c = await sb.from("conversations").upsert(conv, { onConflict: "source,source_id" }).select("id").single();
  if (c.error) throw c.error;

  const msgs = [];
  if (ch.full_messages && ch.pane_text) {
    msgs.push({ source: S, source_id: `${ch.channeltalk_id}:transcript`, conversation_id: c.data.id, sender: "system",
      body: `[채널톡 대화 원문, 2026-11-26 화면에서 옮김]\n\n${ch.pane_text.trim()}`.slice(0, 8000), created_at: openedAt });
  }
  if (lastText) {
    const fromOp = /^Me:\s*/.test(lastText);
    msgs.push({ source: S, source_id: `${ch.channeltalk_id}:last`, conversation_id: c.data.id,
      sender: fromOp ? "operator" : "contact", body: (restoreLines(lastText.replace(/^Me:\s*/, ""), ch.pane_text) ?? lastText.replace(/^Me:\s*/, "")).slice(0, 8000), created_at: conv.last_message_at });
  }
  if (msgs.length) {
    const m = await sb.from("messages").upsert(msgs, { onConflict: "source,source_id" });
    if (m.error) throw m.error;
    msgCount += msgs.length;
  }
}
console.log(`done: conversations ${chats.length}, messages ${msgCount}`);

function siteOf(url) {
  if (!url) return null;
  try {
    const h = new URL(url).host.replace(/^www\./, "");
    if (h === "pofol.works") return "pofol";
    if (h === "with-cto.proofer.tech" || new URL(url).pathname.startsWith("/with-cto")) return "withcto";
    if (h === "ax.proofer.tech") return "ax";
    if (h === "blog.proofer.tech") return "blog";
    if (h === "sism.proofer.tech") return "sism";
    if (h.endsWith("hravengers.co.kr")) return "hravengers";
    if (h === "proofer.tech" || h === "proofer.channel.io") return "proofer";
  } catch {}
  return null;
}
