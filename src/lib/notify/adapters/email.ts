import "server-only";
import { z } from "zod";
import { esc, bubble, facts, mailLayout, muteUrl, sendMail, timeKo, type MailCtx } from "../../mail";
import type { Adapter } from "../types";

// 파비콘이 없으면 첫 글자 칸. 사이트 이름은 메일 앱 자동 링크가 안 되도록 점 뒤에 zero-width 문자를 둔다
const noLink = (t: string) => esc(t).replace(/\./g, ".&#8203;");
const faviconBox = (m: { favicon: string | null } | null, site: string) =>
  m?.favicon ? `<img src="${esc(m.favicon)}" alt="" width="16" height="16" style="vertical-align:-3px;margin-right:6px;border-radius:4px;border:0">`
    : `<span style="display:inline-block;width:16px;height:16px;border-radius:4px;background:#EEF2FF;color:#0020B6;font-size:11px;line-height:16px;text-align:center;margin-right:6px">${esc([...site][0] ?? "")}</span>`;
const siteCell = (m: MailCtx) => `${faviconBox(m, m.site)}${noLink(m.site || "-")}`;

// 메일 어댑터. 운영자용과 고객용 문구를 나눈다.
export const emailAdapter: Adapter = {
  kind: "email",
  label: "메일",
  configSchema: z.object({ from: z.string().optional(), replyTo: z.string().optional() }).passthrough(),
  targetSchema: z.object({ email: z.string().email() }).passthrough(),
  async send(n, target, config) {
    const to = String(target.email ?? "");
    if (!to) return { status: "skipped", error: "no_email" };
    const p = n.payload;
    const m = (p.mail ?? null) as MailCtx | null;
    const brand = { name: p.workspace_name, logo: m?.logo ?? null };
    const now = new Date().toISOString();
    let subject: string, html: string, text: string, from = config.from as string | undefined;
    if (n.audience === "contact") {
      const replies = (p.replies as { name: string; at: string; body: string; avatar?: string | null; letter?: string | null }[] | undefined) ?? p.lines.map((b) => ({ name: p.workspace_name, at: now, body: b, avatar: null as string | null, letter: null as string | null }));
      const shown = replies.slice(-3), more = replies.length - shown.length;
      const last = replies[replies.length - 1];
      // 보낸 사람 표시도 고객에게 보이는 이름으로 바꾼다(주소는 그대로)
      if (!from) {
        const addr = (process.env.MAIL_FROM ?? "noreply@no-reply.proofer.tech").match(/<([^>]+)>/)?.[1] ?? process.env.MAIL_FROM ?? "noreply@no-reply.proofer.tech";
        const disp = last.name.replace(/[<>"\\\r\n,;:@]/g, " ").trim();
        if (disp) from = `${disp} <${addr}>`;
      }
      subject = `${p.workspace_name}에서 답변이 왔어요`;
      const site = m?.site || p.workspace_name;
      const body = shown.map((r) => bubble(r.name, timeKo(r.at), r.body, false, r.avatar, r.letter)).join("")
        + (more > 0 ? `<p style="margin:0 0 12px;font-size:13px;color:#5B6172">외 ${more}개</p>` : "")
        + (m?.firstQuestion ? `<p style="margin:8px 0 0;padding-top:12px;border-top:1px solid #E9EBF2;font-size:13px;color:#5B6172">내 문의: ${esc(m.firstQuestion)}</p>` : "");
      const mute = m?.contactId ? { label: "이 문의 알림 끄기", url: muteUrl(m.contactId, to) } : undefined;
      html = mailLayout({
        brand, preheader: `${last.name}: ${last.body}`.slice(0, 100), title: "문의에 답변이 왔어요", body,
        hint: m ? `${faviconBox(m, site)}${noLink(site)} 문의` : undefined,
        button: { label: "대화 이어가기", url: p.url },
        footNote: `${site} 에서 남긴 문의에 답변이 와서 보내 드려요. 이 메일에 바로 답장하면 전달되지 않아요.`,
        footLink: mute, sentBy: "로 보냄",
      });
      text = `문의에 답변이 왔어요\n\n${shown.map((r) => `${r.name} ${timeKo(r.at)}\n${r.body}`).join("\n\n")}${more > 0 ? `\n\n외 ${more}개` : ""}${m?.firstQuestion ? `\n\n내 문의: ${m.firstQuestion}` : ""}\n\n대화 이어가기: ${p.url}${mute ? `\n이 문의 알림 끄기: ${mute.url}` : ""}\n\n${site} 에서 남긴 문의에 답변이 와서 보내 드려요. 이 메일에 바로 답장하면 전달되지 않아요.`;
    } else {
      const isNew = p.is_new !== false;
      const who = String(p.contact_label ?? "고객");
      const times = (p.times as string[] | undefined) ?? [];
      const last = p.lines[p.lines.length - 1] ?? "";
      subject = isNew ? `새 문의: ${who}${m?.site ? ` · ${m.site}` : ""}` : `${who} 님이 메시지를 보냈어요`;
      const bubbles = p.lines.slice(-3).map((l, i, a) => bubble(who, timeKo(times[times.length - a.length + i] ?? now), l, true)).join("");
      const body = bubbles + (m ? facts([
        ["사이트", siteCell(m)], ["시작 페이지", noLink(m.startPath)],
        ["연락처", m.contactEmail ? `${esc(m.contactEmail)} · ${m.contactVerified ? "확인됨" : "확인 전"}` : "-"],
        ["담당자", esc(m.assignee ?? "없음")],
      ]) : "");
      const settings = String(p.settings_url ?? "");
      html = mailLayout({
        brand, headRight: "받은 문의", preheader: last.slice(0, 100), title: isNew ? `${who} 님이 새로 문의했어요` : `${who} 님이 메시지를 보냈어요`, body,
        hint: "받은 문의", button: { label: "답장하기", url: p.url },
        footNote: `${p.workspace_name} 받은 문의의 새 문의와 고객 메시지를 이메일로 받고 있어요.`,
        footLink: settings ? { label: "내 알림 설정", url: settings } : undefined, sentBy: "",
      });
      text = `${isNew ? `${who} 님이 새로 문의했어요` : `${who} 님이 메시지를 보냈어요`}\n\n${p.lines.slice(-3).join("\n\n")}\n\n${m ? `사이트: ${m.site}\n시작 페이지: ${m.startPath}\n연락처: ${m.contactEmail ?? "-"}${m.contactEmail ? ` · ${m.contactVerified ? "확인됨" : "확인 전"}` : ""}\n담당자: ${m.assignee ?? "없음"}\n\n` : ""}답장하기: ${p.url}${settings ? `\n내 알림 설정: ${settings}` : ""}`;
    }
    try {
      await sendMail({ to, subject, html, text, from, replyTo: config.replyTo as string | undefined });
      return { status: "sent" };
    } catch (e) {
      return { status: "failed", error: (e as Error).message.slice(0, 300) };
    }
  },
};
