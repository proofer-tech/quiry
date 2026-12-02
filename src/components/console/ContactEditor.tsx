"use client";
import { fmtPhone, fmtPhoneInput } from "@/lib/identity";

import { useEffect, useRef, useState } from "react";
import { t, type Locale } from "@/lib/i18n";
import { useConsoleAction } from "@/hooks/useConsoleAction";
import Icon from "./Icon";

type Ident = { value: string; verified: boolean } | null;
const MEMO_EVENT = "q-memo-edit";

// 고객 정보 블록: 제목 옆 '편집'을 누르면 그 자리에서 이름, 이메일, 휴대폰이 입력칸이 된다(페이지 이동 없음).
// email, phone 이 undefined 면 연락처 열람, 편집 권한이 없는 것이라 그 칸은 보기 그대로 둔다.
export function ContactInfo({ ws, contactId, variant, locale, canEdit, name, email, phone, userId, viewName, viewEmail, viewPhone, rest }: {
  ws: string; contactId: string; variant: "page" | "panel"; locale: Locale; canEdit: boolean; name: string | null; email?: Ident; phone?: Ident; userId: string | null;
  viewName: React.ReactNode; viewEmail: React.ReactNode; viewPhone: React.ReactNode; rest: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [n, setN] = useState(""), [e, setE] = useState(""), [p, setP] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const { pending, error, clear, call } = useConsoleAction();
  const canEmail = email !== undefined, canPhone = phone !== undefined;
  const cur = { name: name ?? "", email: email?.value ?? "", phone: fmtPhone(phone?.value ?? "") };
  const dirty = n !== cur.name || (canEmail && e !== cur.email) || (canPhone && p !== cur.phone);
  const emailVerified = !!email?.verified && e === cur.email;

  useEffect(() => { if (editing) nameRef.current?.focus(); }, [editing]);
  const open = () => { setN(cur.name); setE(cur.email); setP(cur.phone); setSaved(false); clear(); setEditing(true); };
  const close = () => { clear(); setEditing(false); };
  const save = () => {
    const body: Record<string, unknown> = { contact_id: contactId };
    if (n !== cur.name) body.name = n;
    if (canEmail && e !== cur.email) body.email = e;
    if (canPhone && p !== cur.phone) body.phone = p;
    call(ws, "contact-edit", body, { refresh: true, onDone: () => { setEditing(false); setSaved(true); } });
  };

  const page = variant === "page";
  const Row = ({ icon, label, children, id }: { icon: React.ComponentProps<typeof Icon>["name"]; label: string; children: React.ReactNode; id?: string }) => page
    ? <div className="q-ckv"><span className="ic" aria-hidden="true"><Icon name={icon} /></span><dt id={id}>{label}</dt><dd>{children}</dd></div>
    : <div className="q-kv"><dt id={id}>{label}</dt><dd>{children}</dd></div>;
  const field = (id: string, label: string, v: string, set: (s: string) => void, o: { type?: string; max: number; mark?: boolean; ref?: React.Ref<HTMLInputElement> }) => (
    <span className="q-edit-field">
      <input id={id} ref={o.ref} className="q-input sm" type={o.type ?? "text"} aria-labelledby={`${id}-l`} value={v} maxLength={o.max} onChange={(x) => { set(x.target.value); setSaved(false); clear(); }} />
      {o.mark && <span className="q-ok-mark" role="img" tabIndex={0} aria-label={t(locale, "console.common.verified")} aria-describedby={`${id}-t`}><span className="q-tip" role="tooltip" id={`${id}-t`}>{t(locale, "console.contactEdit.verifiedTip")}</span><Icon name="check" /></span>}
    </span>
  );
  const none = <span className="q-none">{t(locale, "common.none")}</span>;
  const idUser = `ci-${variant}-${contactId}`;

  const title = <>
    {t(locale, "console.common.customerDetails")}
    {editing && <span className="q-chip brand">{t(locale, "console.contactEdit.editing")}</span>}
    {canEdit && !editing && <button type="button" className="q-link" onClick={open}>{t(locale, "common.edit")}</button>}
    <span className="sr-only" role="status">{saved ? t(locale, "console.contactPanel.saved") : ""}</span>
  </>;
  const rows = editing ? <>
    <Row icon="user" label={t(locale, "console.common.name")} id={`${idUser}-n-l`}>{field(`${idUser}-n`, "", n, setN, { max: 100, ref: nameRef })}</Row>
    <Row icon="mail" label={t(locale, "console.common.email")} id={`${idUser}-e-l`}>{canEmail ? field(`${idUser}-e`, "", e, setE, { type: "email", max: 200, mark: emailVerified }) : viewEmail}</Row>
    <Row icon="phone" label={t(locale, "console.common.mobile")} id={`${idUser}-p-l`}>{canPhone ? field(`${idUser}-p`, "", p, (x) => setP((o) => (x.length < o.length && fmtPhoneInput(x) === o ? fmtPhoneInput(x.slice(0, -1)) : fmtPhoneInput(x))), { type: "tel", max: 40 }) : viewPhone}</Row>
    <Row icon="hash" label={t(locale, "console.common.userId")}>{userId ? <><span>{userId}</span><span className="q-lock" role="img" tabIndex={0} aria-label={t(locale, "console.contactEdit.lockedTip")} title={t(locale, "console.contactEdit.lockedTip")}><Icon name="lock" /></span></> : none}</Row>
  </> : <>
    <Row icon="user" label={t(locale, "console.common.name")}>{viewName}</Row>
    <Row icon="mail" label={t(locale, "console.common.email")}>{viewEmail}</Row>
    <Row icon="phone" label={t(locale, "console.common.mobile")}>{viewPhone}</Row>
    <Row icon="hash" label={t(locale, "console.common.userId")}>{userId ?? none}</Row>
  </>;
  const body = (
    <div className={editing ? "q-editing" : undefined} onKeyDown={(k) => { if (editing && k.key === "Escape") { k.stopPropagation(); close(); } }}>
      <dl className={page ? "q-ckvs" : undefined} style={page ? undefined : { margin: 0 }}>{rows}{rest}</dl>
      {editing && <div className="q-actions" style={{ marginTop: 12 }}>
        {error && <span className="q-muted" role="alert">{error}</span>}
        <button type="button" className="q-btn ghost end" onClick={close}>{t(locale, "common.cancel")}</button>
        <button type="button" className="q-btn outline" disabled={!dirty || pending} aria-busy={pending} onClick={save}>{t(locale, pending ? "common.saving" : "common.save")}</button>
      </div>}
    </div>
  );
  return page ? <section><h2 className="q-cd-h">{title}</h2>{body}</section> : <><h3 className="q-cd-h">{title}</h3>{body}</>;
}

// 고객 메모 블록: 제목 옆 '편집'으로 그 자리에서 고친다. 상단 '메모 쓰기'(MemoButton)도 이 입력칸을 연다.
export function ContactMemo({ ws, contactId, memo, canEdit, locale, variant }: { ws: string; contactId: string; memo: string | null; canEdit: boolean; locale: Locale; variant: "page" | "panel" }) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [m, setM] = useState("");
  const box = useRef<HTMLElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const { pending, error, clear, call } = useConsoleAction();
  const open = () => { setM(memo ?? ""); setSaved(false); clear(); setEditing(true); };
  useEffect(() => {
    const on = () => { if (canEdit && box.current && box.current.getClientRects().length) open(); };
    window.addEventListener(MEMO_EVENT, on);
    return () => window.removeEventListener(MEMO_EVENT, on);
  });
  useEffect(() => { if (editing) { area.current?.focus(); box.current?.scrollIntoView({ block: "nearest" }); } }, [editing]);
  const close = () => { clear(); setEditing(false); };
  const title = <>
    {t(locale, "console.common.customerNote")}
    {editing && <span className="q-chip brand">{t(locale, "console.contactEdit.editing")}</span>}
    {canEdit && !editing && <button type="button" className="q-link" onClick={open}>{t(locale, "common.edit")}</button>}
    <span className="sr-only" role="status">{saved ? t(locale, "console.contactPanel.saved") : ""}</span>
  </>;
  return (
    <section ref={box} id="contact-memo" className={variant === "page" ? "q-cd-memo" : undefined} onKeyDown={(k) => { if (editing && k.key === "Escape") { k.stopPropagation(); close(); } }}>
      <h3 className="q-cd-h">{title}</h3>
      {editing ? (
        <div className="q-editing">
          <label className="sr-only" htmlFor={`cm-${variant}-${contactId}`}>{t(locale, "console.common.customerNote")}</label>
          <textarea id={`cm-${variant}-${contactId}`} ref={area} className="q-textarea" style={{ minHeight: 72 }} value={m} maxLength={4000} onChange={(x) => setM(x.target.value)} />
          <div className="q-actions" style={{ marginTop: 8 }}>
            {error && <span className="q-muted" role="alert">{error}</span>}
            <button type="button" className="q-btn ghost end" onClick={close}>{t(locale, "common.cancel")}</button>
            <button type="button" className="q-btn outline" disabled={m === (memo ?? "") || pending} aria-busy={pending} onClick={() => call(ws, "contact-edit", { contact_id: contactId, memo: m }, { refresh: true, onDone: () => { setEditing(false); setSaved(true); } })}>{t(locale, pending ? "common.saving" : "common.save")}</button>
          </div>
        </div>
      ) : memo ? <p className="q-cnote">{memo}</p> : <p><span className="q-none">{t(locale, "common.none")}</span></p>}
    </section>
  );
}

export function MemoButton({ locale }: { locale: Locale }) {
  return <button type="button" className="q-btn outline" onClick={() => window.dispatchEvent(new Event(MEMO_EVENT))}><Icon name="pencil" />{t(locale, "console.contactDetail.addNote")}</button>;
}
