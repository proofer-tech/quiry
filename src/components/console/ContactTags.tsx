"use client";

import { useEffect, useRef, useState } from "react";
import { t, type Locale } from "@/lib/i18n";
import { useConsoleAction } from "@/hooks/useConsoleAction";
import Icon from "./Icon";

export type TagView = { id: string; name: string; color: string };

// 고객 상세의 태그 칸: 칩의 x 로 빼고, '+ 태그'에서 고르거나 새 이름을 쳐서 단다(저장은 그 자리에서 바로).
export default function ContactTags({ ws, contactId, locale, canEdit, tags, all }: { ws: string; contactId: string; locale: Locale; canEdit: boolean; tags: TagView[]; all: TagView[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const { pending, error, clear, call } = useConsoleAction();
  useEffect(() => { if (open) input.current?.focus(); }, [open]);

  const send = (body: { add?: string[]; remove?: string[] }, done?: () => void) => call(ws, "contact-tags", { contact_id: contactId, ...body }, { refresh: true, onDone: done });
  const have = new Set(tags.map((x) => x.id));
  const key = q.trim().toLowerCase();
  const list = all.filter((x) => !have.has(x.id) && x.name.toLowerCase().includes(key));
  const exact = key && all.some((x) => x.name.toLowerCase() === key);
  const pick = (name: string) => send({ add: [name] }, () => { setQ(""); setOpen(false); });

  return (
    <section className="q-cd-tags" onKeyDown={(k) => { if (open && k.key === "Escape") { k.stopPropagation(); setOpen(false); setQ(""); clear(); } }}>
      <h2 className="q-cd-h">{t(locale, "console.contactTags.title")}</h2>
      <div className="q-tgs">
        {tags.map((x) => (
          <span key={x.id} className={`q-tag ${x.color}`}>{x.name}
            {canEdit && <button type="button" disabled={pending} aria-label={t(locale, "console.contactTags.remove", { name: x.name })} onClick={() => send({ remove: [x.id] })}><Icon name="x" /></button>}
          </span>
        ))}
        {tags.length === 0 && !canEdit && <span className="q-none">{t(locale, "common.none")}</span>}
        {canEdit && <button type="button" className="q-tadd" aria-expanded={open} onClick={() => { clear(); setOpen(!open); }}><Icon name="plus" />{t(locale, "console.contactTags.add")}</button>}
      </div>
      {open && (
        <div className="q-tpick">
          <input ref={input} className="q-input sm" value={q} maxLength={40} placeholder={t(locale, "console.contactTags.placeholder")} aria-label={t(locale, "console.contactTags.placeholder")}
            onChange={(x) => { setQ(x.target.value); clear(); }} onKeyDown={(k) => { if (k.key === "Enter" && key && !pending) { k.preventDefault(); pick(exact ? all.find((x) => x.name.toLowerCase() === key)!.name : q.trim()); } }} />
          <div className="q-tlist">
            {list.map((x) => <button key={x.id} type="button" className="q-pop-item" disabled={pending} onClick={() => pick(x.name)}><span className={`q-tag ${x.color}`}>{x.name}</span></button>)}
            {key && !exact && <button type="button" className="q-pop-item" disabled={pending} onClick={() => pick(q.trim())}>{t(locale, "console.contactTags.create", { name: q.trim() })}</button>}
            {!key && list.length === 0 && <span className="q-muted">{t(locale, "console.contactTags.noneLeft")}</span>}
          </div>
        </div>
      )}
      {error && <p className="q-muted" role="alert">{error}</p>}
    </section>
  );
}
