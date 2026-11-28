import "server-only";
import { z } from "zod";
import { esc, mailShell, sendMail } from "../../mail";
import type { Adapter } from "../types";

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
    const quote = p.lines.map((l) => `<p style="margin:0 0 8px;padding:10px 12px;background:#F6F7FA;border-radius:8px;white-space:pre-wrap">${esc(l)}</p>`).join("");
    const button = (label: string) =>
      `<p style="margin:20px 0 0"><a href="${esc(p.url)}" style="display:inline-block;padding:10px 16px;background:#344FE0;color:#fff;border-radius:6px;text-decoration:none;font-weight:700">${label}</a></p>`;
    let subject: string, html: string, text: string;
    if (n.audience === "contact") {
      subject = `[${p.workspace_name}] 문의하신 내용에 답변이 도착했어요`;
      html = mailShell(`<p style="margin:0 0 12px">문의하신 내용에 답변이 도착했어요.</p>${quote}${button("답변 보기")}`, p.workspace_name);
      text = `문의하신 내용에 답변이 도착했어요.\n\n${p.lines.join("\n\n")}\n\n답변 보기: ${p.url}\n\n${p.workspace_name}`;
    } else {
      subject = `[quiry] ${p.title}`;
      html = mailShell(`<p style="margin:0 0 12px">${esc(p.title)}</p>${quote}${button("콘솔에서 보기")}`, `quiry · ${p.workspace_name}`);
      text = `${p.title}\n\n${p.lines.join("\n\n")}\n\n콘솔에서 보기: ${p.url}`;
    }
    try {
      await sendMail({ to, subject, html, text, from: config.from as string | undefined, replyTo: config.replyTo as string | undefined });
      return { status: "sent" };
    } catch (e) {
      return { status: "failed", error: (e as Error).message.slice(0, 300) };
    }
  },
};
