"use client";

import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { Markdown } from "@tiptap/markdown";
import { Placeholder } from "@tiptap/extensions";
import { extensions, normalize } from "./md-wysiwyg";

// 동의 문구 마크다운 위지윅(시안 TermItemEditor). 값은 마크다운 문자열 그대로 받고 돌려준다.
// value 는 처음 값으로만 읽는다. 마운트 직후와 setContent 에서는 onChange 를 부르지 않는다(본문이 비어 있을 때 부모 값이 지워지는 문제 방지).
type Lb = Record<"bold" | "italic" | "ul" | "ol" | "link" | "table" | "site" | "siteBtn" | "raw" | "rawAria" | "wys" | "apply" | "unlink" | "linkBad" | "addRow" | "addCol" | "delRow" | "delCol" | "delTable", string>;
const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform ?? "");
const MOD = MAC ? "⌘" : "Ctrl+";
const svg = (d: ReactNode) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const ICON = {
  ul: svg(<><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></>),
  ol: svg(<path d="M10 6h10M10 12h10M10 18h10M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" />),
  link: svg(<><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>),
  table: svg(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M3 15h18M9 4v16" /></>),
};
// 위지윅은 제목 노드를 끄고 있어서 `# 제목` 이 들어 있으면 문서 전체가 거부되어 빈 편집기가 된다. 제목 줄은 굵은 글씨 줄로 바꿔 넣는다.
// ponytail: 편집기에서 고쳐 저장하면 제목 표기가 굵은 글씨로 바뀐다. 공개 MdBlock 이 제목을 그리게 되면 heading 을 켜고 이 변환을 뺀다.
const forEditor = (md: string) => md.replace(/^ {0,3}#{1,6}[ \t]+(.+?)[ \t#]*$/gm, "**$1**");
const okUrl = (u: string) => /^(https?:|mailto:)/i.test(u);

export default function MdEditor({ value, onChange, disabled, label, placeholder, L }: { value: string; onChange: (v: string) => void; disabled: boolean; label: string; placeholder: string; L: Lb }) {
  const [raw, setRaw] = useState(false);
  const [text, setText] = useState(value);
  const [h, setH] = useState(0);
  const [link, setLink] = useState<{ url: string; err: boolean; left: number } | null>(null);
  const [tip, setTip] = useState<{ t: string; x: number; y: number } | null>(null);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const box = useRef<HTMLDivElement>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined), openLink = useRef<() => void>(() => {});
  const editor = useEditor({
    extensions: [...extensions(L.siteBtn), Markdown, Placeholder.configure({ placeholder })],
    content: forEditor(value), contentType: "markdown", editable: !disabled, immediatelyRender: false,
    editorProps: {
      attributes: { class: "td-wys", "aria-label": label },
      handleKeyDown: (_v, e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openLink.current(); return true; } return false; },
    },
    onUpdate: ({ editor: e }) => onChange(normalize(e.getMarkdown())),
    onTransaction: () => tick(),
  });
  useEffect(() => { editor?.setEditable(!disabled, false); }, [editor, disabled]);
  const c = () => editor!.chain().focus();
  const toggleRaw = () => {
    if (!editor) return;
    if (!raw) { setH(box.current?.querySelector(".td-wys")?.getBoundingClientRect().height ?? 0); setText(normalize(editor.getMarkdown())); setLink(null); }
    else editor.commands.setContent(forEditor(text), { contentType: "markdown", emitUpdate: false });
    setRaw(!raw);
  };
  const place = (el: Element) => { const r = el.getBoundingClientRect(), b = box.current!.getBoundingClientRect(); return { left: r.left - b.left, top: r.bottom }; };
  openLink.current = () => {
    if (!editor || disabled || raw) return;
    const btn = box.current?.querySelector('[data-k="link"]'); if (!btn) return;
    setLink({ url: editor.getAttributes("link").href ?? "https://", err: false, left: place(btn).left });
  };
  const apply = () => {
    if (!editor || !link) return;
    const url = link.url.trim();
    if (!okUrl(url)) { setLink({ ...link, err: true }); return; }
    if (editor.isActive("link") || !editor.state.selection.empty) c().extendMarkRange("link").setLink({ href: url }).run();
    else c().insertContent({ type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] }).run();
    setLink(null);
  };
  const close = () => { setLink(null); editor?.commands.focus(); };
  const showTip = (el: Element, t: string) => { clearTimeout(timer.current); timer.current = setTimeout(() => { const r = el.getBoundingClientRect(); setTip({ t, x: r.left + r.width / 2, y: r.bottom + 8 }); }, 400); };
  const hideTip = () => { clearTimeout(timer.current); setTip(null); };
  const B = (k: string, name: string, on: () => void, o: { icon?: ReactNode; active?: boolean; dg?: boolean; keys?: string; cls?: string; off?: boolean; aria?: string } = {}) =>
    <button key={k} type="button" className={`td-wy-b${o.dg ? " dg" : ""}${o.cls ? ` ${o.cls}` : ""}`} data-k={k} aria-label={o.aria ?? name} aria-pressed={o.active ?? undefined} disabled={o.off ?? !editor}
      onMouseEnter={(e) => showTip(e.currentTarget, o.keys ? `${o.aria ?? name} ${o.keys}` : (o.aria ?? name))} onMouseLeave={hideTip} onMouseDown={(e) => e.preventDefault()} onClick={() => { hideTip(); on(); }}>{o.icon ?? name}</button>;
  const sep = (k: string) => <span key={k} className="td-wy-sep" />;
  const f = raw; // 원문 보기에서는 서식 버튼이 모두 꺼진다
  const inTable = !!editor?.isActive("table");
  return (
    <div className={`td-wy${disabled ? " ro" : ""}`} ref={box}>
      <div className={`td-wy-box${disabled ? "" : " editable"}`}>
        {!disabled && <div className="td-wy-bar" role="toolbar" aria-label={label}>
          {B("bold", L.bold, () => c().toggleBold().run(), { icon: <b>B</b>, active: !!editor?.isActive("bold"), keys: `${MOD}B`, off: f || !editor })}
          {B("italic", L.italic, () => c().toggleItalic().run(), { icon: <i>I</i>, active: !!editor?.isActive("italic"), keys: `${MOD}I`, off: f || !editor })}
          {sep("s1")}
          {B("ul", L.ul, () => c().toggleBulletList().run(), { icon: ICON.ul, active: !!editor?.isActive("bulletList"), off: f || !editor })}
          {B("ol", L.ol, () => c().toggleOrderedList().run(), { icon: ICON.ol, active: !!editor?.isActive("orderedList"), off: f || !editor })}
          {sep("s2")}
          {B("link", L.link, () => (link ? close() : openLink.current()), { icon: ICON.link, active: !!editor?.isActive("link"), keys: `${MOD}K`, off: f || !editor })}
          {B("table", L.table, () => c().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run(), { icon: ICON.table, active: inTable, off: f || !editor })}
          {B("site", L.siteBtn, () => c().insertContent({ type: "siteSlot" }).run(), { aria: L.site, off: f || !editor })}
          {inTable && !raw && <>
            {sep("s3")}
            {B("addRow", L.addRow, () => c().addRowAfter().run())}
            {B("addCol", L.addCol, () => c().addColumnAfter().run())}
            {B("delRow", L.delRow, () => c().deleteRow().run())}
            {B("delCol", L.delCol, () => c().deleteColumn().run())}
            {B("delTable", L.delTable, () => c().deleteTable().run(), { dg: true })}
          </>}
          {B("raw", raw ? L.wys : L.raw, toggleRaw, { cls: "td-wy-md", active: raw, aria: raw ? L.wys : L.rawAria, off: !editor })}
        </div>}
        {raw
          ? <textarea className="td-wy-raw" aria-label={label} value={text} style={{ height: h || undefined }} spellCheck={false} disabled={disabled} onChange={(e) => { setText(e.target.value); onChange(e.target.value); }} />
          : <EditorContent editor={editor} />}
      </div>
      {link && !raw && (
        <div className="td-wy-pop" role="dialog" aria-label={L.link} style={{ left: link.left }}>
          <div className="td-wy-prow">
            <input className="sd-input sm" autoFocus value={link.url} aria-invalid={link.err} onChange={(e) => setLink({ ...link, url: e.target.value, err: false })}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } else if (e.key === "Escape") { e.preventDefault(); close(); } }} />
            <button type="button" className="sd-btn sm" onClick={apply}>{L.apply}</button>
            {editor?.isActive("link") && <button type="button" className="sd-btn ghost sm" onClick={() => { c().extendMarkRange("link").unsetLink().run(); setLink(null); }}>{L.unlink}</button>}
          </div>
          {link.err && <p className="td-err" role="alert">{L.linkBad}</p>}
        </div>
      )}
      {tip && <span className="td-wy-tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.t}</span>}
    </div>
  );
}
