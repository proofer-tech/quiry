"use client";
import { useState } from "react";
import Icon from "@/components/console/Icon";
import type { AvatarStackItem } from "@/components/AvatarStack";
import { t, type Locale } from "@/lib/i18n";
import FormShare, { type Access, type Install } from "../FormShare";

// 응답 탭 상단 오른쪽(시안 FormResponses): 미리 보기, 공유, 저장. 이 탭에는 고칠 것이 없어 저장은 늘 꺼져 있다.
export default function TopActions({ ws, wsName, locale, formId, title, manage, access, members, install, partner }: {
  ws: string; wsName: string; locale: Locale; formId: string; title: string; manage: boolean; access: Access; members: { items: AvatarStackItem[]; count: number }; install: Install; partner?: boolean;
}) {
  const [sharing, setSharing] = useState(false);
  const [acc, setAcc] = useState<Access>(access);
  return (
    <div className="qe-end">
      <a className="qe-btn ghost" href={`https://form.quiry.me/f/${formId}`} target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>{t(locale, "form.edit.preview")}</a>
      <button type="button" className="qe-btn outline" aria-haspopup="dialog" onClick={() => setSharing(true)}><Icon name="share" />{t(locale, "form.edit.share")}</button>
      <button type="button" className="qe-btn" disabled>{t(locale, "form.edit.save")}</button>
      {sharing && <FormShare ws={ws} wsName={wsName} locale={locale} formId={formId} title={title} manage={manage} initial={acc} members={members} install={install} partner={partner} onClose={() => setSharing(false)} onSaved={setAcc} />}
    </div>
  );
}
