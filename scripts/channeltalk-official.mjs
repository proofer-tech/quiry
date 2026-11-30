// 채널톡 유료 플랜 공식 데이터 다운로드(JSON, 대화 내역 포함) 어댑터. 공식 형식 해석은 이 파일에만 둔다.
// 실물 파일 없이 스펙-v1 12절로 만든 가정이라, 첫 고객 파일이 오면 F 의 필드명과 아래 함수만 고친다.
import { spawnSync } from "node:child_process";

// 필드명 후보. 앞에서부터 처음 있는 값을 쓴다.
const F = {
  root: { chats: ["userChats", "UserChat data", "chats"], messages: ["messages", "Message data"], users: ["users", "User data"], managers: ["managers", "Manager data"] },
  chat: { id: ["id", "chatId"], user: ["userId", "user_id"], opened: ["openedAt", "createdAt"], closed: ["closedAt"], page: ["page", "pageUrl", "url"] },
  msg: { id: ["id", "messageId"], chat: ["chatId", "userChatId"], who: ["personType", "senderType"], text: ["plainText", "text", "message"], at: ["createdAt", "sentAt"], person: ["personId"] },
  user: { id: ["id", "memberId", "userId"], email: ["email", "profile.email"], name: ["name", "profile.name"], mobile: ["mobileNumber", "profile.mobileNumber"] },
};
const pick = (o, names) => { for (const n of names) { const v = n.split(".").reduce((a, k) => a?.[k], o) ?? o?.[n]; if (v !== undefined && v !== null && v !== "") return v; } return undefined; };
const list = (o, names) => { const v = pick(o, names); return Array.isArray(v) ? v : []; };
// 시각: epoch ms 또는 ISO 문자열
const iso = (v) => { if (v == null) return null; const d = new Date(typeof v === "number" ? v : /^\d+$/.test(v) ? Number(v) : v); return isNaN(d) ? null : d.toISOString(); };
const SENDER = (w) => (/manager|operator|team|agent/i.test(w ?? "") ? "operator" : /bot|system/i.test(w ?? "") ? "system" : "contact");

// 공식 JSON 이 맞는 모양인지 판별한다
export const looksOfficial = (json) => !Array.isArray(json) && list(json, F.root.chats).length > 0 && list(json, F.root.messages).length > 0 && !json.chats;

// 비밀번호 걸린 zip 에서 JSON 한 개를 꺼낸다. 비밀번호는 stdin 으로만 넘겨 ps 와 로그에 안 남는다.
// ponytail: python zipfile 은 ZipCrypto 만 푼다. AES zip 이면 오류가 나니 풀어서 JSON 을 직접 넘긴다.
export function readZip(path, password) {
  const py = "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);pw=sys.stdin.read().encode();n=[x for x in z.namelist() if x.lower().endswith('.json')];sys.stdout.buffer.write(z.read(n[0],pw))";
  const r = spawnSync("python3", ["-I", "-c", py, path], { input: password ?? "", maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error("zip 을 열지 못했습니다(비밀번호 오류, 암호화 방식 미지원, JSON 없음 중 하나). AES 면 직접 풀어 JSON 을 넘기세요");
  return r.stdout.toString("utf8");
}

// 공식 JSON -> { people, convs, msgs } (workspace_id, widget_id 는 가져오는 쪽이 채운다)
export function parseOfficial(json) {
  const people = new Map();
  for (const u of list(json, F.root.users)) {
    const id = String(pick(u, F.user.id) ?? ""); if (!id) continue;
    people.set(id, { source_id: id, email: pick(u, F.user.email) ?? null, name: pick(u, F.user.name) ?? null, mobile: pick(u, F.user.mobile) ?? null, raw: u });
  }
  const byChat = new Map();
  for (const m of list(json, F.root.messages)) { const c = String(pick(m, F.msg.chat)); (byChat.get(c) ?? byChat.set(c, []).get(c)).push(m); }
  const convs = [], msgs = [];
  for (const ch of list(json, F.root.chats)) {
    const id = String(pick(ch, F.chat.id)), uid = String(pick(ch, F.chat.user) ?? `chat:${id}`);
    if (!people.has(uid)) people.set(uid, { source_id: uid, email: null, name: null, mobile: null, raw: { from_chat: id } });
    const ms = (byChat.get(id) ?? []).map((m) => ({ m, at: iso(pick(m, F.msg.at)) })).sort((a, b) => (a.at ?? "") < (b.at ?? "") ? -1 : 1);
    const opened = iso(pick(ch, F.chat.opened)) ?? ms[0]?.at ?? new Date(0).toISOString();
    const rows = ms.filter(({ m }) => String(pick(m, F.msg.text) ?? "").trim()).map(({ m, at }, i) => ({
      conv: id, source_id: `${id}:${pick(m, F.msg.id) ?? i}`, sender_type: SENDER(pick(m, F.msg.who)),
      body: String(pick(m, F.msg.text)).slice(0, 8000), created_at: at ?? opened,
    }));
    const last = rows.at(-1);
    msgs.push(...rows);
    convs.push({
      source_id: id, contact_key: uid, page_url: pick(ch, F.chat.page) ?? null, status: "closed", has_full_history: rows.length > 0,
      created_at: opened, last_message_at: last?.created_at ?? iso(pick(ch, F.chat.closed)) ?? opened,
      last_message_preview: last ? last.body.slice(0, 120) : null, last_message_sender: last?.sender_type === "system" ? null : last?.sender_type ?? null,
      contact_unread_count: 0, operator_unread_count: 0, raw: ch,
    });
  }
  return { people, convs, msgs };
}
