"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import Avatar from "@/components/console/Avatar";
import ContactLink from "@/components/console/ContactLink";
import Icon from "@/components/console/Icon";
import { OpenConv } from "./ImportFlow";

// 응답 한 줄을 눌러 오른쪽에 전체를 보는 패널(시안 FormResponsesDetail). 표는 서버가 그리고, 줄 클릭과 Enter 는 이 컴포넌트가 표 위에서 받는다.
// 고른 응답은 주소의 ?r= 에 남긴다(history.replaceState). 쪽 끝에서 J/K 를 누르면 prevHref/nextHref 로 쪽을 넘긴다.
// ponytail: 패널 내용은 지금 쪽 응답만 서버가 보낸다. 다른 쪽의 응답으로는 쪽을 넘겨 가며 이동한다
export type Item = {
  id: string; name: string; company: string; when: string; full: string; reply: string; replyCode: string;
  contact: { id: string; avatar: { avatar_animal: string | null; avatar_color: string | null } } | null;
  answers: { key: string; label: string; hidden: boolean; value: string; okMail: boolean }[];
  imported: string | null; conv: string | null; openable: boolean;
};

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export default function ResponseDetail({ ws, items, offset, total, selected, prevHref, nextHref, inbox, origin, locale }: {
  ws: string; items: Item[]; offset: number; total: number; selected: string | null; prevHref: string | null; nextHref: string | null; inbox: string; origin: string; locale: Locale;
}) {
  const router = useRouter();
  const [cur, setCur] = useState<string | null>(items.some((i) => i.id === selected) ? selected : null);
  const [copied, setCopied] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const idx = items.findIndex((i) => i.id === cur);
  const it = idx >= 0 ? items[idx] : null;

  // 쪽이 바뀌면(서버가 새 items 를 보내면) 고른 응답을 서버 값으로 맞춘다
  useEffect(() => { setCur(items.some((i) => i.id === selected) ? selected : null); }, [items, selected]);

  const close = useCallback(() => {
    setCur((c) => { if (c) document.querySelector<HTMLElement>(`tr[data-r="${c}"]`)?.focus(); return null; });
  }, []);
  const step = useCallback((d: 1 | -1) => {
    const n = items[idx + d];
    if (n) setCur(n.id);
    else { const h = d > 0 ? nextHref : prevHref; if (h) router.push(h); }
  }, [items, idx, nextHref, prevHref, router]);

  // 표 줄 열기: 줄 안의 링크, 버튼은 각자 동작하고, 글을 끌어 고르는 중에는 열지 않는다
  useEffect(() => {
    const tb = document.querySelector(".qr-tb tbody");
    if (!tb) return;
    const pick = (e: Event) => (e.target as Element).closest<HTMLElement>("tr[data-r]");
    const click = (e: Event) => {
      const tr = pick(e);
      if (!tr || (e.target as Element).closest("a,button") || window.getSelection()?.toString()) return;
      setCur(tr.dataset.r!);
    };
    const key = (e: Event) => { const k = (e as KeyboardEvent).key, tr = pick(e); if (tr && e.target === tr && (k === "Enter" || k === " ")) { e.preventDefault(); setCur(tr.dataset.r!); } };
    tb.addEventListener("click", click); tb.addEventListener("keydown", key);
    return () => { tb.removeEventListener("click", click); tb.removeEventListener("keydown", key); };
  }, []);

  // 고른 줄 표시, 주소 반영, 열림 이벤트, 포커스는 고른 응답이 바뀔 때만
  const last = useRef<string | null>(null);
  useEffect(() => {
    document.querySelectorAll("tr[data-r]").forEach((tr) => { const on = (tr as HTMLElement).dataset.r === cur; tr.classList.toggle("sel", on); on ? tr.setAttribute("aria-selected", "true") : tr.removeAttribute("aria-selected"); });
    const u = new URL(window.location.href);
    if (cur) u.searchParams.set("r", cur); else u.searchParams.delete("r");
    if (u.href !== window.location.href) window.history.replaceState(window.history.state, "", u);
    if (cur && cur !== last.current) {
      panel.current?.focus();
      fetch(`/api/console/${ws}/form-response-opened`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ response_id: cur }) }).catch(() => null);
      document.querySelector(`tr[data-r="${cur}"]`)?.scrollIntoView({ block: "nearest" });
    }
    last.current = cur;
  }, [cur, ws]);

  useEffect(() => {
    if (!cur) return;
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (e.key === "Escape") close();
      else if (e.key === "j" || e.key === "J") step(1);
      else if (e.key === "k" || e.key === "K") step(-1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [cur, close, step]);

  if (!it) return null;
  const vis = it.answers.filter((a) => !a.hidden), hid = it.answers.filter((a) => a.hidden);
  const copy = async () => {
    await navigator.clipboard.writeText(it.answers.filter((a) => a.value).map((a) => `${a.label || a.key}: ${a.value}`).join("\n")).catch(() => null);
    setCopied(true); setTimeout(() => setCopied(false), 1600);
  };
  const dl = (a: Item["answers"][number]) => (
    <div key={a.key}>
      <dt>{a.label || a.key}<span className="mono">{a.key}</span></dt>
      <dd className={a.hidden ? "mono" : undefined}>{a.value || <span className="dim">-</span>}{a.okMail && <span className="okm" role="img" aria-label={t(locale, "form.res.verifiedMail")}><Icon name="check" /></span>}</dd>
    </div>
  );
  const arrow = (up: boolean) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={up ? "m18 15-6-6-6 6" : "m6 9 6 6 6-6"} /></svg>;

  return (
    <aside ref={panel} className="rd" role="dialog" aria-label={t(locale, "form.res.d.dlg", { name: it.name })} tabIndex={-1}>
      <header className="rd-h">
        <h2>{t(locale, "form.res.d.title")}</h2><span className="qr-n qe-num rd-n">{t(locale, "form.res.d.pos", { total, n: offset + idx + 1 })}</span>
        <div className="rd-end">
          <button type="button" className="ib" aria-label={t(locale, "form.res.d.prev")} title={t(locale, "form.res.d.prevT")} disabled={idx === 0 && !prevHref} onClick={() => step(-1)}>{arrow(true)}</button>
          <button type="button" className="ib" aria-label={t(locale, "form.res.d.next")} title={t(locale, "form.res.d.nextT")} disabled={idx === items.length - 1 && !nextHref} onClick={() => step(1)}>{arrow(false)}</button>
          <button type="button" className="ib" aria-label={t(locale, "form.res.d.close")} title={t(locale, "form.res.d.closeT")} onClick={close}><Icon name="x" /></button>
        </div>
      </header>
      <div className="rd-b">
        <div className="who">
          {it.contact ? <Avatar who={it.contact.avatar} label={it.name} size="lg" /> : <span className="q-av lg" aria-hidden="true">{(it.name.trim()[0] ?? "?").toUpperCase()}</span>}
          <div><b>{it.name}</b><span className="rd-sub">{it.company ? `${it.company} · ` : ""}{t(locale, "form.res.d.when", { when: it.when })}</span></div>
          {it.reply && <span className="rd-end"><span className={`qe-chip dot ${it.replyCode === "end" ? "end" : it.replyCode === "done" ? "ok" : "memo"}`}>{it.reply}</span></span>}
        </div>
        <dl className="ans">{vis.map(dl)}</dl>
        {hid.length > 0 && <><p className="sub-h">{t(locale, "form.res.d.hidden")}</p><dl className="ans">{hid.map(dl)}</dl></>}
        <dl className="meta">
          <dt>{t(locale, "form.res.d.submitted")}</dt><dd className="qe-num">{it.full}</dd>
          {it.imported !== null && <><dt>{t(locale, "form.res.d.imported")}</dt><dd>{it.imported || t(locale, "form.res.d.file")}</dd></>}
          <dt>{t(locale, "form.res.col.customer")}</dt><dd>{it.contact ? <ContactLink ws={ws} id={it.contact.id} locale={locale} origin={origin} className="link-q">{it.name}</ContactLink> : <span className="dim">-</span>}</dd>
        </dl>
      </div>
      <footer className="rd-f">
        <span className="rd-sub"><kbd>J</kbd> <kbd>K</kbd> {t(locale, "form.res.d.kbd")}</span>
        <div className="rd-end">
          <button type="button" className="qe-btn outline" onClick={copy}>{t(locale, copied ? "form.res.d.copied" : "form.res.d.copy")}</button>
          {it.conv ? <a className="qe-btn q" href={`${inbox}${it.conv}`}>{t(locale, "form.res.viewConv")}<Icon name="arrowUpRight" /></a> : it.openable ? <OpenConv locale={locale} ws={ws} responseId={it.id} inbox={inbox} cls="qe-btn q" label={t(locale, "form.res.viewConv")} /> : null}
        </div>
      </footer>
    </aside>
  );
}
