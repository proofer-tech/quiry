import "server-only";
import { z } from "zod";
import { esc, bubble, facts, mailLayout, sendMail, timeKo, type MailCtx } from "../../mail";
import { deliver } from "../../send-deliver";
import { systemMail, type SystemMail } from "../../system-mail";
import { DEFAULT_LOCALE, isLocale, t, tn, type Locale } from "../../i18n";
import { mailFrom } from "../../site-view";
import { MAIL_ADDR } from "../../mail-addr";
import type { Adapter } from "../types";
import { issueOffCode, offUrl } from "../off";

// 파비콘이 없으면 첫 글자 칸. 사이트 이름은 메일 앱 자동 링크가 안 되도록 점 뒤에 zero-width 문자를 둔다
const noLink = (t: string) => esc(t).replace(/\./g, ".&#8203;");
const faviconBox = (m: { favicon: string | null } | null, site: string) =>
  m?.favicon ? `<img src="${esc(m.favicon)}" alt="" width="16" height="16" style="vertical-align:-3px;margin-right:6px;border-radius:4px;border:0">`
    : `<span style="display:inline-block;width:16px;height:16px;border-radius:4px;background:#EEF2FF;color:#0020B6;font-size:11px;line-height:16px;text-align:center;margin-right:6px">${esc([...site][0] ?? "")}</span>`;
const siteCell = (m: MailCtx) => `${faviconBox(m, m.site)}${noLink(m.site || "-")}`;

// "이름 <주소>" 나 이름만 적은 값에서 이름을 꺼낸다. 주소만 적었으면 빈 값이다
const displayName = (v: unknown) => { const s = typeof v === "string" ? v : ""; return s.includes("<") ? s.split("<")[0] : s.includes("@") ? "" : s; };

// 메일 어댑터. 운영자용과 고객용 문구를 나눈다.
export const emailAdapter: Adapter = {
  kind: "email",
  label: t(DEFAULT_LOCALE, "notify.adapter.email"),
  configSchema: z.object({ from: z.string().optional(), replyTo: z.string().optional() }).passthrough(),
  targetSchema: z.object({ email: z.string().email() }).passthrough(),
  async send(n, target, config) {
    const to = String(target.email ?? "");
    if (!to) return { status: "skipped", error: "no_email" };
    const p = n.payload;
    const L: Locale = isLocale(p.locale) ? p.locale : DEFAULT_LOCALE; // 받는 사람 언어(고객은 contacts.locale, 멤버는 accounts.locale)
    const m = (p.mail ?? null) as MailCtx | null;
    const brand = { name: p.workspace_name, logo: m?.logo ?? null };
    const now = new Date().toISOString();
    // 문의 메일의 주소는 늘 chat 이다. 어댑터 설정의 from 은 표시 이름만 읽고, 없으면 사이트의 보내는 이름을 쓴다
    const addr = MAIL_ADDR.chat;
    let subject: string, html: string, text: string, tpl: SystemMail | null = null, from = mailFrom({ mail_from_name: displayName(config.from) }, addr) ?? (n.audience === "contact" ? mailFrom({ mail_from_name: p.mail_from_name as string | null }, addr) : `${t(L, "mail.shell.fromName")} <${addr}>`);
    // 고객 메일만 사이트의 답장 주소를 쓴다. 운영자 알림은 보내는 이름 기본값(quiry)이고 Reply-To 가 없다
    const replyTo = n.audience === "contact" ? (p.mail_reply_to as string | null) || (config.replyTo as string | undefined) : (config.replyTo as string | undefined);
    if (n.audience === "contact") {
      const replies = (p.replies as { name: string; at: string; body: string; avatar?: string | null; letter?: string | null; ai?: boolean }[] | undefined) ?? p.lines.map((b) => ({ name: p.workspace_name, at: now, body: b, avatar: null as string | null, letter: null as string | null, ai: false }));
      const shown = replies.slice(-3), more = replies.length - shown.length;
      const last = replies[replies.length - 1];
      // 보낸 사람 표시도 고객에게 보이는 이름으로 바꾼다(주소는 그대로)
      if (!from) {
        const disp = last.name.replace(/[<>"\\\r\n,;:@]/g, " ").trim();
        if (disp) from = `${disp} <${addr}>`;
      }
      subject = t(L, "mail.customerReply.subject", { workspace: p.workspace_name });
      // 시스템 템플릿(inquiry_reply)이 있으면 제목과 안내 문단을 거기서 읽는다. 한국어 받는 사람만 쓰고, 없거나 실패하면 위 기본 문구 그대로다
      if (L === "ko") tpl = await systemMail("inquiry_reply");
      if (tpl) subject = tpl.subject;
      const site = m?.site || p.workspace_name;
      const intro = tpl?.paragraphs.map((x) => `<p style="margin:0 0 12px;font-size:14px;color:#1F2330">${esc(x)}</p>`).join("") ?? "";
      const body = intro + shown.map((r) => bubble(r.name, timeKo(r.at, L), r.body, false, r.avatar, r.letter, r.ai ? t(L, "common.aiReply") : null)).join("")
        + (more > 0 ? `<p style="margin:0 0 12px;font-size:13px;color:#5B6172">${esc(tn(L, "mail.customerReply.more", more))}</p>` : "")
        + (m?.firstQuestion ? `<p style="margin:8px 0 0;padding-top:12px;border-top:1px solid #E9EBF2;font-size:13px;color:#5B6172">${esc(t(L, "mail.customerReply.myQuestion", { question: m.firstQuestion }))}</p>` : "");
      // 이 문의의 답변 알림 끄기 링크(눌러서 로그인 없이 바로 끈다). 코드를 만들지 못해도 메일은 나간다
      const off = m?.contactId && n.conversation_id ? await issueOffCode({ ws: n.workspace_id, conv: n.conversation_id, contact: m.contactId, channel: "email" }).catch(() => null) : null;
      const mute = off ? { label: t(L, "mail.customerReply.muteLink"), url: offUrl(off) } : undefined;
      html = mailLayout({
        hideBrand: p.hide_brand === true, brand, preheader: `${last.name}: ${last.body}`.slice(0, 100), title: t(L, "mail.customerReply.title"), body,
        hint: m ? (([a, b]) => `${esc(a)}${faviconBox(m, site)}${noLink(site)}${esc(b ?? "")}`)(t(L, "mail.customerReply.hint", { site: "\u0000" }).split("\u0000")) : undefined,
        button: { label: t(L, "mail.customerReply.button"), url: p.url },
        footNote: t(L, "mail.customerReply.footNote", { site }),
        footLink: mute, sentBy: true,
      }, L);
      text = `${t(L, "mail.customerReply.title")}\n\n${tpl?.paragraphs.length ? `${tpl.paragraphs.join("\n\n")}\n\n` : ""}${shown.map((r) => `${r.name} ${timeKo(r.at, L)}\n${r.body}`).join("\n\n")}${more > 0 ? `\n\n${tn(L, "mail.customerReply.more", more)}` : ""}${m?.firstQuestion ? `\n\n${t(L, "mail.customerReply.myQuestion", { question: m.firstQuestion })}` : ""}\n\n${t(L, "mail.customerReply.button")}: ${p.url}${mute ? `\n${mute.label}: ${mute.url}` : ""}\n\n${t(L, "mail.customerReply.footNote", { site })}`;
    } else {
      const isNew = p.is_new !== false;
      const who = String(p.contact_label ?? t(L, "mail.member.customerFallback"));
      const times = (p.times as string[] | undefined) ?? [];
      const last = p.lines[p.lines.length - 1] ?? "";
      const title = t(L, isNew ? "mail.memberNewConversation.title" : "mail.memberNewMessage.title", { name: who });
      subject = isNew ? t(L, "mail.memberNewConversation.subject", { name: who, site: m?.site ?? "" }).replace(/ · $/, "") : title;
      const bubbles = p.lines.slice(-3).map((l, i, a) => bubble(who, timeKo(times[times.length - a.length + i] ?? now, L), l, true)).join("");
      const vf = m ? (m.contactVerified ? t(L, "mail.member.fact.verified") : t(L, "mail.member.fact.unverified")) : "";
      const body = bubbles + (m ? facts([
        [t(L, "mail.member.fact.site"), siteCell(m)], [t(L, "mail.member.fact.startPage"), noLink(m.startPath)],
        [t(L, "mail.member.fact.contact"), m.contactEmail ? `${esc(m.contactEmail)} · ${vf}` : "-"],
        [t(L, "mail.member.fact.assignee"), esc(m.assignee ?? t(L, "mail.common.none"))],
      ]) : "");
      const settings = String(p.settings_url ?? "");
      const inbox = t(L, "mail.memberNewConversation.inbox");
      html = mailLayout({
        hideBrand: p.hide_brand === true, brand, headRight: inbox, preheader: last.slice(0, 100), title, body,
        hint: inbox, button: { label: t(L, "mail.member.replyButton"), url: p.url },
        footNote: t(L, "mail.member.footNote", { workspace: p.workspace_name }),
        footLink: settings ? { label: t(L, "mail.member.settingsLink"), url: settings } : undefined,
      }, L);
      text = `${title}\n\n${p.lines.slice(-3).join("\n\n")}\n\n${m ? `${t(L, "mail.member.fact.site")}: ${m.site}\n${t(L, "mail.member.fact.startPage")}: ${m.startPath}\n${t(L, "mail.member.fact.contact")}: ${m.contactEmail ?? "-"}${m.contactEmail ? ` · ${vf}` : ""}\n${t(L, "mail.member.fact.assignee")}: ${m.assignee ?? t(L, "mail.common.none")}\n\n` : ""}${t(L, "mail.member.replyButton")}: ${p.url}${settings ? `\n${t(L, "mail.member.settingsLink")}: ${settings}` : ""}`;
    }
    try {
      // 고객 답변 알림은 센드 발송 계층으로. 멤버 알림은 quiry 자체 메일이다
      if (n.audience === "contact") return await deliver({ channel: "mail", ws: n.workspace_id, to, subject, html, text, from, replyTo, locale: L, notificationId: n.id, source: tpl ? "system_template" : undefined });
      await sendMail({ to, subject, html, text, from, replyTo, locale: L, workspaceId: n.workspace_id });
      return { status: "sent" };
    } catch (e) {
      return { status: "failed", error: (e as Error).message.slice(0, 300) };
    }
  },
};
