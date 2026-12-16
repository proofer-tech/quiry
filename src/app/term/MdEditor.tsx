"use client";

import { useEffect, useReducer, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { Markdown } from "@tiptap/markdown";
import { extensions, normalize, SITE_TOKEN } from "./md-wysiwyg";

// 동의 문구 마크다운 위지윅. 값은 마크다운 문자열 그대로 받고 돌려준다(value 는 처음 값과 원문 보기에서 돌아올 때만 읽는다).
type Lb = Record<"bold" | "italic" | "ul" | "ol" | "link" | "table" | "site" | "raw" | "wys" | "linkAsk", string>;
export default function MdEditor({ value, onChange, disabled, label, placeholder, L }: { value: string; onChange: (v: string) => void; disabled: boolean; label: string; placeholder: string; L: Lb }) {
  const [raw, setRaw] = useState(false);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const editor = useEditor({
    extensions: [...extensions(), Markdown],
    content: value, contentType: "markdown", editable: !disabled, immediatelyRender: false,
    editorProps: { attributes: { class: "sd-input td-ed-ta td-wys", "aria-label": label, "data-placeholder": placeholder } },
    onUpdate: ({ editor: e }) => onChange(normalize(e.getMarkdown())),
    onTransaction: () => tick(),
  });
  useEffect(() => { editor?.setEditable(!disabled); }, [editor, disabled]);
  const toggleRaw = () => {
    if (raw && editor) editor.commands.setContent(value, { contentType: "markdown" });
    setRaw(!raw);
  };
  const link = () => {
    if (!editor) return;
    const url = window.prompt(L.linkAsk, editor.getAttributes("link").href ?? "https://")?.trim();
    if (url === undefined) return;
    if (!url) editor.chain().focus().unsetLink().run();
    else if (/^(https?:|mailto:)/i.test(url)) editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };
  const c = () => editor!.chain().focus();
  const B = (k: string, text: string, on: () => void, active = false) =>
    <button key={k} type="button" className="sd-btn outline td-tb" data-k={k} aria-pressed={active} disabled={disabled || (!raw ? !editor : k !== "raw")} onClick={on}>{text}</button>;
  return (
    <div className="td-wy">
      <div className="td-tbar" role="toolbar" aria-label={label}>
        {!raw && editor && <>
          {B("bold", L.bold, () => c().toggleBold().run(), editor.isActive("bold"))}
          {B("italic", L.italic, () => c().toggleItalic().run(), editor.isActive("italic"))}
          {B("ul", L.ul, () => c().toggleBulletList().run(), editor.isActive("bulletList"))}
          {B("ol", L.ol, () => c().toggleOrderedList().run(), editor.isActive("orderedList"))}
          {B("link", L.link, link, editor.isActive("link"))}
          {B("table", L.table, () => c().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run())}
          {B("site", L.site, () => c().insertContent(SITE_TOKEN).run())}
        </>}
        {B("raw", raw ? L.wys : L.raw, toggleRaw, raw)}
      </div>
      {raw
        ? <textarea className="sd-input td-ed-ta" aria-label={label} value={value} placeholder={placeholder} disabled={disabled} onChange={(e) => onChange(e.target.value)} spellCheck={false} />
        : <EditorContent editor={editor} />}
    </div>
  );
}
