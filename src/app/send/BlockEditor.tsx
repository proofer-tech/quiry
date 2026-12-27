"use client";
import { useEffect, useRef, useState } from "react";
import LkIcon from "@/app/link/LkIcon";
import PopPanel from "@/components/PopPanel";
import { VarMenu } from "./Vars";
import { filterOpts, tokenOf, type VarOpt } from "@/lib/send-compose-vars";
import { btnColor, btnInk, isHex, isHttpUrl, isHttpsUrl, mergeText, splitText, type EditResult, type Block, type Run } from "@/lib/send-blocks";

// 메일 본문 편집기(시안 NewsCompose). 노션처럼 블록으로 쓴다: / 메뉴, 마크다운 단축키(#, ##, -, 1., >, ---), 글자를 고르면 굵게, 기울임, 링크, {이름},
// 블록 손잡이로 순서 바꾸기, Enter 로 새 블록, 빈 목록 줄에서 Enter 로 목록 나가기, 빈 블록에서 Backspace 로 본문으로 바꾸거나 지우기. 붙여 넣기는 서식 없는 글로 받는다.
// 글 칸의 내용은 화면(DOM)이 들고 있고, 칠 때마다 글 조각(Run)으로 읽어 상태에 넣는다. 블록을 바꾸거나 넣을 때는 새 id 로 다시 그려 화면의 글을 새로 채운다.
export type EBlock = Block & { id: string };
type Kind = Block["type"];
const TEXT: Kind[] = ["p", "h1", "h2", "quote"];
const isText = (t: Kind) => TEXT.includes(t);
const isList = (t: Kind) => t === "ul" || t === "ol";
const MD: Record<string, Kind> = { "#": "h1", "##": "h2", "-": "ul", "*": "ul", "1.": "ol", ">": "quote" };
const KINDS: { g: "g.text" | "g.insert"; t: Kind; ic: string }[] = [
  { g: "g.text", t: "p", ic: "Aa" }, { g: "g.text", t: "h1", ic: "H1" }, { g: "g.text", t: "h2", ic: "H2" }, { g: "g.text", t: "ul", ic: "•" },
  { g: "g.text", t: "ol", ic: "1." }, { g: "g.text", t: "quote", ic: "“" },
  { g: "g.insert", t: "img", ic: "" }, { g: "g.insert", t: "btn", ic: "" }, { g: "g.insert", t: "hr", ic: "—" }, { g: "g.insert", t: "sp", ic: "↕" },
];
let seq = 0;
export const nid = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;
// 처음 블록의 id 는 순서로 정한다(서버에서 그린 화면과 브라우저의 첫 화면이 같아야 한다). 새 블록은 nid 로 겹치지 않게 만든다
export const withIds = (bs: Block[]): EBlock[] => bs.map((b, i) => ({ ...b, id: `i${i}` }) as EBlock);

const escH = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const runsHtml = (runs: Run[], label: string) => runs.map((r) => {
  if (r.v) return `<span class="sd-var" contenteditable="false" data-var="1" data-label="${escH(label)}"></span>`;
  let h = escH(r.text).replace(/\n/g, "<br>");
  if (r.b) h = `<b>${h}</b>`;
  if (r.i) h = `<i>${h}</i>`;
  if (r.href) h = `<a href="${escH(r.href)}">${h}</a>`;
  return h;
}).join("");

// 화면의 글을 읽어 글 조각으로 만든다
function parseRuns(el: Element): Run[] {
  const out: Run[] = [];
  const push = (r: Run) => { const l = out[out.length - 1]; if (l && !l.v && !r.v && l.b === r.b && l.i === r.i && l.href === r.href) l.text += r.text; else out.push(r); };
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      const text = (n.textContent ?? "").replace(/ /g, " ").replace(/​/g, "");
      const p = n.parentElement;
      if (!text || !p) return;
      const a = p.closest("a");
      const r: Run = { text };
      // 굵게와 기울임은 태그와 직접 준 스타일로만 읽는다(제목의 기본 굵기는 굵게로 치지 않는다)
      let b: boolean | null = null, i: boolean | null = null;
      for (let e: Element | null = p; e && !e.hasAttribute("data-bid"); e = e.parentElement) {
        const st = (e as HTMLElement).style;
        if (b === null) b = st?.fontWeight ? parseInt(st.fontWeight, 10) >= 600 || st.fontWeight === "bold" : /^(B|STRONG)$/.test(e.tagName) ? true : null;
        if (i === null) i = st?.fontStyle ? st.fontStyle === "italic" : /^(I|EM)$/.test(e.tagName) ? true : null;
      }
      if (b) r.b = true;
      if (i) r.i = true;
      const href = a?.getAttribute("href");
      if (href && isHttpUrl(href)) r.href = href;
      push(r);
      return;
    }
    if (n.nodeType !== 1) return;
    const e = n as Element;
    if (e.classList.contains("sd-var")) { out.push({ text: "", v: true }); return; }
    if (e.tagName === "BR") { push({ text: "\n" }); return; }
    e.childNodes.forEach(walk);
  };
  el.childNodes.forEach(walk);
  while (out.length && !out[out.length - 1].v && out[out.length - 1].text === "\n") out.pop();
  return out;
}
// 글자 수(치환자와 줄바꿈은 1칸)로 센 자리에 커서 범위를 접는다
function placeAt(host: HTMLElement, r: Range, n: number) {
  const w = document.createTreeWalker(host, NodeFilter.SHOW_ALL);
  let node: Node | null;
  while ((node = w.nextNode())) {
    const e = node as Element, par = node.parentElement;
    if (node.nodeType === 3 && !par?.closest(".sd-var")) {
      const len = (node.textContent ?? "").length;
      if (n <= len) { r.setStart(node, n); r.collapse(true); return; }
      n -= len;
    } else if (node.nodeType === 1 && (e.classList.contains("sd-var") || e.tagName === "BR")) {
      if (n <= 1) { r.setStartAfter(node); r.collapse(true); if (n === 0) { r.setStartBefore(node); r.collapse(true); } return; }
      n -= 1;
    }
  }
  r.collapse(false);
}
const hostOf = (n: Node | null) => ((n && (n.nodeType === 1 ? (n as Element) : n.parentElement))?.closest('[contenteditable="true"][data-bid]') as HTMLElement | null) ?? null;
const blank = (b: EBlock) => isText(b.type) && "runs" in b && !b.runs.some((r) => r.v || r.text.replace(/^\//, "").trim());

function make(t: Kind, id: string, wsBtn?: string): EBlock {
  if (isText(t)) return { id, type: t as "p", runs: [] };
  if (isList(t)) return { id, type: t as "ul", items: [[]] };
  if (t === "img") return { id, type: "img", url: "", alt: "" };
  if (t === "btn") return { id, type: "btn", label: "", url: "", ...(isHex(wsBtn) ? { color: wsBtn.toUpperCase() } : {}) }; // 새 버튼은 워크스페이스 기본 버튼 색으로 시작한다
  if (t === "sp") return { id, type: "sp", size: 32 };
  return { id, type: "hr" };
}

type Slash = { id: string; plus: boolean; q: string; idx: number; top: number; left: number };
type VarState = { typed: boolean; q: string; idx: number; top: number; left: number; host: HTMLElement; range: Range };
type Bub = { top: number; left: number; bold: boolean; italic: boolean };

export default function BlockEditor({ blocks, setBlocks, T, upload, wsBtn, varOpts = [] }: { blocks: EBlock[]; setBlocks: (f: (l: EBlock[]) => EBlock[]) => void; T: Record<string, string>; upload: (file: File) => Promise<string | null>; wsBtn?: string; varOpts?: VarOpt[] }) {
  const mk = (t: Kind, id: string) => make(t, id, wsBtn);
  const B = useRef(blocks); B.current = blocks;
  const root = useRef<HTMLDivElement>(null);
  const focusId = useRef<string | null>(null);
  const focusAt = useRef<number | "start" | null>(null); // 새로 그린 블록에서 커서를 놓을 자리(없으면 맨 끝)
  const dragId = useRef<string | null>(null);
  const [slash, setSlash] = useState<Slash | null>(null);
  const [bub, setBub] = useState<Bub | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [vm, setVm] = useState<VarState | null>(null); // 치환자 메뉴: { 를 치거나 버튼으로 연다
  const [vdef, setVdef] = useState("");
  const lastSel = useRef<{ host: HTMLElement; range: Range } | null>(null);
  const vbtn = useRef<HTMLButtonElement>(null);
  const [opt, setOpt] = useState<string | null>(null); // 옵션 팝오버가 열린 블록(한 번에 하나)
  const hdOf = (id: string) => root.current?.querySelector<HTMLElement>(`.sd-b[data-id="${id}"] .sd-gut .hd`) ?? null;

  useEffect(() => {
    const id = focusId.current;
    if (!id || !root.current) return;
    focusId.current = null;
    const el = root.current.querySelector<HTMLElement>(`[contenteditable="true"][data-bid="${id}"]`);
    if (!el) return;
    el.focus();
    const tgt = el.tagName === "UL" || el.tagName === "OL" ? (el.lastElementChild ?? el) : el;
    const r = document.createRange(); r.selectNodeContents(tgt);
    const at = focusAt.current; focusAt.current = null;
    if (at === "start") r.collapse(true);
    else if (typeof at === "number") placeAt(el, r, at);
    else r.collapse(false);
    const s = getSelection(); s?.removeAllRanges(); s?.addRange(r);
  });

  const restructure = (fn: (l: EBlock[]) => EBlock[], focus: string | null) => { setSlash(null); setBub(null); focusId.current = focus; setBlocks(() => fn(B.current)); };
  const update = (id: string, patch: Partial<EBlock>) => setBlocks((l) => l.map((x) => (x.id === id ? ({ ...x, ...patch } as EBlock) : x)));
  const insertKind = (anchor: string | null, t: Kind, replaceIfBlank: boolean) => {
    const id = nid(), pid = nid();
    restructure((bs) => {
      const i = bs.findIndex((x) => x.id === anchor), nb = mk(t, id);
      const extra = t === "hr" || t === "sp" || t === "img" ? [mk("p", pid)] : [];
      if (i < 0) return [...bs, nb, ...extra];
      const cur = bs[i], bare = "runs" in cur ? ({ ...cur, runs: strip(cur.runs) } as EBlock) : cur; // / 로 연 메뉴의 입력 글자는 센다
      if (replaceIfBlank && blank(bare)) return [...bs.slice(0, i), nb, ...extra, ...bs.slice(i + 1)];
      return [...bs.slice(0, i + 1), nb, ...extra, ...bs.slice(i + 1)];
    }, t === "img" ? null : t === "hr" || t === "sp" ? pid : id);
  };
  const strip = (runs: Run[]) => runs.map((r) => (r.v ? r : { ...r, text: r.text.replace(/\/[^/]*$/, "") })).filter((r) => r.v || r.text);
  const changeKind = (id: string, t: Kind) => {
    const nidv = nid();
    restructure((bs) => bs.map((x) => {
      if (x.id !== id) return x;
      if (isText(t) && "runs" in x) return { ...x, id: nidv, type: t as "p", runs: strip(x.runs) } as EBlock;
      if (isList(t) && "runs" in x) return { id: nidv, type: t as "ul", items: [strip(x.runs)] };
      return mk(t, nidv);
    }), nidv);
  };

  // / 메뉴
  const q = slash?.q ?? "";
  const kinds = KINDS.filter((k) => !q || `${T[`k.${k.t}`]} ${T[`k.${k.t}.kw`]}`.toLowerCase().includes(q.toLowerCase()));
  const idx = slash ? Math.min(slash.idx, Math.max(0, kinds.length - 1)) : 0;
  const openSlash = (id: string, plus: boolean, query = "") => {
    const wr = root.current?.getBoundingClientRect(), br = root.current?.querySelector(`.sd-b[data-id="${id}"]`)?.getBoundingClientRect();
    let top = 0, left = 0;
    if (wr && br) { top = br.bottom - wr.top + 4; if (br.bottom + 390 > window.innerHeight) top = br.top - wr.top - 384; left = br.left - wr.left + 4; }
    setSlash({ id, plus, q: query, idx: 0, top, left });
    setBub(null);
  };
  const pickKind = (k: { t: Kind }) => {
    if (!slash) return;
    const b = B.current.find((x) => x.id === slash.id);
    if (b && !slash.plus && isText(b.type) && "runs" in b) {
      const rest = b.runs.some((r) => r.v || r.text.replace(/\/[^/]*$/, "").trim());
      if (isText(k.t) && (rest || k.t !== "p")) { changeKind(b.id, k.t); return; }
      const host = root.current?.querySelector<HTMLElement>(`[contenteditable="true"][data-bid="${b.id}"]`);
      if (host) { const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT); let n: Node | null, last: Node | null = null; while ((n = w.nextNode())) last = n; if (last) last.textContent = (last.textContent ?? "").replace(/\/[^/]*$/, ""); }
    }
    insertKind(slash.id, k.t, !slash.plus);
  };

  const sync = (el: HTMLElement) => {
    const id = el.getAttribute("data-bid"), b = B.current.find((x) => x.id === id);
    if (!id || !b) return;
    if (isText(b.type)) update(id, { runs: parseRuns(el) } as Partial<EBlock>);
    else if (isList(b.type)) update(id, { items: [...el.querySelectorAll(":scope > li")].map(parseRuns) } as Partial<EBlock>);
    else if (b.type === "btn") update(id, { label: el.textContent ?? "" } as Partial<EBlock>);
  };

  // 치환자 메뉴. 글에는 {키} 나 {키|기본값} 글자로 들어가고, { 와 친 글자는 지우고 넣는다
  const vshown = vm ? filterOpts(varOpts, vm.q) : [];
  const placeVar = (host: HTMLElement, range: Range, typed: boolean, q: string) => {
    const wr = root.current?.getBoundingClientRect(), r = range.getBoundingClientRect(), br = r.width || r.height ? r : host.getBoundingClientRect();
    let top = 0, left = 0;
    if (wr) { top = br.bottom - wr.top + 4; if (br.bottom + 420 > window.innerHeight) top = br.top - wr.top - 414; left = Math.max(0, br.left - wr.left); }
    setVm((o) => ({ typed, q, idx: o && o.q === q ? o.idx : 0, top, left, host, range }));
  };
  const insertVar = (o: VarOpt) => {
    if (!vm) return;
    const { host, range, typed } = vm, tok = tokenOf(o, vdef);
    host.focus();
    const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(range);
    if (typed && range.startContainer.nodeType === 3) {
      const t = range.startContainer.textContent ?? "", i = t.lastIndexOf("{", range.startOffset - 1);
      if (i >= 0) { const r = document.createRange(); r.setStart(range.startContainer, i); r.setEnd(range.startContainer, range.startOffset); sel?.removeAllRanges(); sel?.addRange(r); r.deleteContents(); }
    }
    document.execCommand("insertText", false, tok);
    setVm(null); setVdef("");
    sync(host);
  };
  const openVarButton = () => {
    const l = lastSel.current ?? (() => { const h = root.current?.querySelector<HTMLElement>('[contenteditable="true"][data-bid]'); if (!h) return null; const r = document.createRange(); r.selectNodeContents(h); r.collapse(false); return { host: h, range: r }; })();
    if (l) placeVar(l.host, l.range, false, "");
  };
  useEffect(() => {
    const on = () => { const s = getSelection(), h = hostOf(s?.anchorNode ?? null); if (s && h && s.rangeCount) lastSel.current = { host: h, range: s.getRangeAt(0).cloneRange() }; };
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, []);

  const onInput = (e: React.FormEvent<HTMLElement>) => {
    const el = e.currentTarget, id = el.getAttribute("data-bid") ?? "", b = B.current.find((x) => x.id === id);
    if (!b) return;
    if (isText(b.type)) {
      const t = el.textContent ?? "";
      if (t === "") el.innerHTML = "";
      if (t === "---") { el.textContent = ""; insertKind(id, "hr", true); return; }
      const sel = getSelection(), vt = sel?.anchorNode?.nodeType === 3 ? (sel.anchorNode.textContent ?? "").slice(0, sel.anchorOffset).match(/\{([^{}|\n]{0,40})$/) : null;
      if (vt && varOpts.length && sel?.rangeCount) { placeVar(el, sel.getRangeAt(0).cloneRange(), true, vt[1]); setSlash(null); sync(el); return; }
      if (vm?.typed) setVm(null);
      const m = t.match(/(?:^|\s)\/([^\s/]*)$/);
      if (m) { if (!slash || slash.id !== id) openSlash(id, false, m[1]); else setSlash({ ...slash, q: m[1], idx: 0 }); }
      else if (slash && !slash.plus) setSlash(null);
    }
    sync(el);
  };
  const onKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing) return;
    const el = e.currentTarget, id = el.getAttribute("data-bid") ?? "", b = B.current.find((x) => x.id === id);
    if (!b) return;
    if (vm?.typed) {
      if (e.key === "ArrowDown") { e.preventDefault(); setVm({ ...vm, idx: (vm.idx + 1) % Math.max(1, vshown.length) }); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setVm({ ...vm, idx: (vm.idx - 1 + vshown.length) % Math.max(1, vshown.length) }); return; }
      if (e.key === "Enter") { e.preventDefault(); const o = vshown[Math.min(vm.idx, vshown.length - 1)]; if (o) insertVar(o); return; }
      if (e.key === "Escape") { e.preventDefault(); setVm(null); return; }
    }
    if (slash) {
      if (e.key === "ArrowDown") { e.preventDefault(); setSlash({ ...slash, idx: (idx + 1) % Math.max(1, kinds.length) }); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setSlash({ ...slash, idx: (idx - 1 + kinds.length) % Math.max(1, kinds.length) }); return; }
      if (e.key === "Enter") { e.preventDefault(); if (kinds[idx]) pickKind(kinds[idx]); return; }
      if (e.key === "Escape") { e.preventDefault(); setSlash(null); return; }
    }
    const text = el.textContent ?? "";
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && isText(b.type) && "runs" in b && (e.key === "Enter" || e.key === "Backspace" || e.key === "Delete")) {
      const sel = getSelection(), rg = sel?.rangeCount ? sel.getRangeAt(0) : null;
      if (rg && el.contains(rg.startContainer) && el.contains(rg.endContainer)) {
        const inVar = (n: Node) => !!(n.nodeType === 1 ? (n as Element) : n.parentElement)?.closest(".sd-var");
        if (e.key === "Enter" && (inVar(rg.startContainer) || inVar(rg.endContainer))) { e.preventDefault(); return; }
        const runsOf = (from: (r: Range) => void) => { const r = document.createRange(); r.selectNodeContents(el); from(r); const d = document.createElement("div"); d.appendChild(r.cloneContents()); return parseRuns(d); };
        const before = runsOf((r) => r.setEnd(rg.startContainer, rg.startOffset)), after = runsOf((r) => r.setStart(rg.endContainer, rg.endOffset));
        const bs = B.current, i = bs.findIndex((x) => x.id === id);
        let res: EditResult | null = null;
        if (e.key === "Enter") res = splitText(bs, id, before, after, [nid(), nid()]);
        else if (rg.collapsed && e.key === "Backspace" && before.length === 0 && text !== "") { if (i > 0 && isText(bs[i - 1].type)) res = mergeText(bs, id, -1, nid()); }
        else if (rg.collapsed && e.key === "Delete" && after.length === 0) { if (i >= 0 && i + 1 < bs.length) { res = mergeText(bs, id, 1, nid()); if (!res) { e.preventDefault(); return; } } }
        if (res) {
          e.preventDefault();
          const out = res.blocks as EBlock[];
          focusAt.current = res.at === "end" ? null : res.at;
          restructure(() => out, res.focus);
          return;
        }
      }
    }
    if (e.key === "Enter" && !e.shiftKey && (isText(b.type) || b.type === "btn")) { e.preventDefault(); insertKind(id, "p", false); return; }
    if (e.key === "Enter" && !e.shiftKey && isList(b.type)) {
      const lis = el.querySelectorAll(":scope > li"), last = lis[lis.length - 1], s = getSelection();
      if (last && (last.textContent ?? "").trim() === "" && s?.anchorNode && (s.anchorNode === last || last.contains(s.anchorNode))) {
        e.preventDefault();
        const pid = nid();
        restructure((bs) => {
          const i = bs.findIndex((x) => x.id === id), cur = bs[i];
          if (!("items" in cur)) return bs;
          const items = cur.items.slice(0, -1);
          return [...bs.slice(0, i), ...(items.length ? [{ ...cur, id: nid(), items } as EBlock] : []), mk("p", pid), ...bs.slice(i + 1)];
        }, pid);
      }
      return;
    }
    if (e.key === "Backspace" && text === "" && !el.querySelector(".sd-var")) {
      if (b.type !== "p" && isText(b.type)) { e.preventDefault(); changeKind(id, "p"); return; }
      const i = B.current.findIndex((x) => x.id === id);
      if (i > 0 && B.current.length > 1) {
        e.preventDefault();
        const prev = B.current[i - 1];
        restructure((bs) => bs.filter((x) => x.id !== id), isText(prev.type) || isList(prev.type) || prev.type === "btn" ? prev.id : null);
      }
      return;
    }
    if (e.key === " " && b.type === "p" && MD[text]) { e.preventDefault(); el.textContent = ""; const t = MD[text]; const nidv = nid(); restructure((bs) => bs.map((x) => (x.id === id ? mk(t, nidv) : x)), nidv); }
  };
  const onPaste = (e: React.ClipboardEvent) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); };

  // 글자를 고르면 나오는 말풍선
  const checkSel = () => {
    const s = getSelection();
    if (!root.current || !s || !s.rangeCount || s.isCollapsed) { if (bub) setBub(null); return; }
    const r = s.getRangeAt(0), host = hostOf(r.commonAncestorContainer);
    if (!host || host.classList.contains("lbl") || !root.current.contains(host)) { if (bub) setBub(null); return; }
    const wr = root.current.getBoundingClientRect(), rr = r.getBoundingClientRect();
    setBub({ top: Math.round(rr.top - wr.top - 44), left: Math.max(8, Math.round(rr.left - wr.left + rr.width / 2 - 110)), bold: document.queryCommandState("bold"), italic: document.queryCommandState("italic") });
  };
  const cmd = (fn: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    const host = hostOf(getSelection()?.anchorNode ?? null);
    fn();
    if (host) sync(host);
    setTimeout(checkSel, 0);
  };

  // 끌어서 옮기기
  const clearDrop = () => root.current?.querySelectorAll(".sd-b").forEach((x) => x.classList.remove("drop-a", "drop-b"));
  const moveBlock = (from: string, to: string, after: boolean) => restructure((bs) => {
    const m = bs.find((x) => x.id === from), rest = bs.filter((x) => x.id !== from), i = rest.findIndex((x) => x.id === to);
    if (!m || i < 0) return bs;
    rest.splice(after ? i + 1 : i, 0, m);
    return rest;
  }, null);
  const onDragOver = (e: React.DragEvent) => {
    if (!dragId.current) return;
    e.preventDefault(); clearDrop();
    const t = (e.target as HTMLElement).closest?.(".sd-b") as HTMLElement | null;
    if (t && t.getAttribute("data-id") !== dragId.current) { const r = t.getBoundingClientRect(); t.classList.add(e.clientY < r.top + r.height / 2 ? "drop-a" : "drop-b"); }
  };
  const onDrop = (e: React.DragEvent) => {
    if (!dragId.current) return;
    e.preventDefault();
    const t = root.current?.querySelector<HTMLElement>(".drop-a, .drop-b"), from = dragId.current;
    dragId.current = null;
    if (!t) return;
    const to = t.getAttribute("data-id") ?? "", after = t.classList.contains("drop-b");
    clearDrop(); moveBlock(from, to, after);
  };
  const onDragEnd = () => { dragId.current = null; clearDrop(); root.current?.querySelectorAll(".sd-b").forEach((x) => x.removeAttribute("draggable")); };

  const doUpload = async (id: string, file: File | undefined) => {
    if (!file) return;
    setBusy(id);
    const url = await upload(file);
    setBusy(null);
    if (url) update(id, { url } as Partial<EBlock>);
  };
  const pickFile = (id: string) => { const el = document.createElement("input"); el.type = "file"; el.accept = "image/png,image/jpeg,image/webp,image/gif"; el.onchange = () => void doUpload(id, el.files?.[0]); el.click(); };

  const ph = (t: Kind) => T[`ph.${t}`] ?? "";
  const rich = (b: EBlock) => <RichText key={b.id} b={b} label={T.varLabel} ph={ph(b.type)} onInput={onInput} onKeyDown={onKey} onPaste={onPaste} />;
  let g = "";

  return (
    <div className="sd-docwrap" ref={root} onMouseUp={checkSel} onKeyUp={checkSel}>
      {varOpts.length > 0 && (
        <div className="sd-vbar"><span className="sd-muted">{T.bodyLabel}</span>
          <button ref={vbtn} type="button" className="sd-btn outline xs" aria-haspopup="dialog" aria-expanded={!!vm} onMouseDown={(e) => { e.preventDefault(); if (vm) setVm(null); else openVarButton(); }}>{T.vBtn}</button></div>
      )}
      <div className="sd-doc" role="group" aria-label={T.bodyLabel} onDragOver={onDragOver} onDrop={onDrop} onDragEnd={onDragEnd}>
        {blocks.map((b) => {
          // 옵션 있는 블록(버튼, 이미지, 여백): 손잡이를 끌면 옮기고 누르면 옵션 팝오버(시안 PR #140). 빠진 필수 값(버튼 https 링크, 이미지 대체 텍스트)이 있으면 주황
          const hasOpt = b.type === "img" || b.type === "btn" || b.type === "sp";
          const warn = (b.type === "img" && !b.alt.trim()) || (b.type === "btn" && !isHttpsUrl(b.url));
          const hdLabel = b.type === "img" ? T.hdImg : b.type === "btn" ? T.hdBtn : b.type === "sp" ? T.hdSp : T.drag;
          return (
          <div key={b.id} className={`sd-b${blocks.length === 1 ? " only" : ""}`} data-t={b.type} data-id={b.id}
            onDragStart={(e) => { if (!dragId.current) return; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", ""); } catch { /* 일부 브라우저 */ } }}>
            <div className="sd-gut">
              <button type="button" className="ad" aria-label={T.addBelow} title={T.addBelow} onClick={() => openSlash(b.id, true)}><LkIcon name="plus" /></button>
              <button type="button" className={`hd${hasOpt ? " has-opt" : ""}${warn ? " warn" : ""}`} aria-label={hdLabel} title={hdLabel} aria-haspopup={hasOpt ? "dialog" : undefined} aria-expanded={hasOpt ? opt === b.id : undefined}
                onMouseDown={(e) => { dragId.current = b.id; e.currentTarget.closest(".sd-b")?.setAttribute("draggable", "true"); }}
                onClick={(e) => { if (!hasOpt) return; dragId.current = null; e.currentTarget.closest(".sd-b")?.removeAttribute("draggable"); setOpt(opt === b.id ? null : b.id); setSlash(null); setBub(null); }}
                onKeyDown={(e) => {
                  const i = B.current.findIndex((x) => x.id === b.id);
                  if (e.key === "ArrowUp" && i > 0) { e.preventDefault(); moveBlock(b.id, B.current[i - 1].id, false); }
                  if (e.key === "ArrowDown" && i < B.current.length - 1) { e.preventDefault(); moveBlock(b.id, B.current[i + 1].id, true); }
                }}><LkIcon name="grip" /></button>
            </div>
            {(isText(b.type) || isList(b.type)) && rich(b)}
            {b.type === "img" && (
              <div className="sd-bimg">
                <button type="button" className={`pic${b.url ? "" : " empty"}`} onClick={() => pickFile(b.id)} aria-busy={busy === b.id}
                  onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
                  onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void doUpload(b.id, e.dataTransfer.files[0]); } }}>
                  {b.url ? <img src={b.url} alt="" /> : <><LkIcon name="image" />{busy === b.id ? T.imgUploading : T.imgEmpty}</>}
                </button>
              </div>
            )}
            {b.type === "img" && opt === b.id && (
              <PopPanel kind="form" className="sd-opop" label={T.optImg} title={T.optImg} closeLabel={T.close} onClose={() => setOpt(null)} trigger={() => hdOf(b.id)}>
                <label className="row">{T.imgAlt}<input className={b.alt.trim() ? "" : "warn"} value={b.alt} maxLength={200} placeholder={T.imgAltHint} onChange={(e) => update(b.id, { alt: e.target.value } as Partial<EBlock>)} /></label>
              </PopPanel>
            )}
            {b.type === "btn" && (
              <div className="sd-bbtn" style={{ ["--bb" as string]: btnColor(b.color, wsBtn), ["--bi" as string]: btnInk(btnColor(b.color, wsBtn)) }}>
                {rich(b)}
              </div>
            )}
            {b.type === "btn" && opt === b.id && (
              <PopPanel kind="form" className="sd-opop" label={T.optBtn} title={T.optBtn} closeLabel={T.close} onClose={() => setOpt(null)} trigger={() => hdOf(b.id)}>
                <label className="row">{T.link}<input value={b.url} className={isHttpsUrl(b.url) ? "" : "warn"} maxLength={2000} placeholder={T.btnUrlHint} onChange={(e) => update(b.id, { url: e.target.value } as Partial<EBlock>)} /></label>
                <div className="row"><span>{T.btnColorLabel}</span><BtnColor value={btnColor(b.color, wsBtn)} T={T} onPick={(c) => update(b.id, { color: c } as Partial<EBlock>)} /></div>
                <p className="hint">{T.btnColorHint}</p>
              </PopPanel>
            )}
            {b.type === "hr" && <div className="sd-bhr"><hr /></div>}
            {b.type === "sp" && (
              <div className="sd-bsp"><span>{T.spText.replace("{n}", String(b.size))}</span></div>
            )}
            {b.type === "sp" && opt === b.id && (
              <PopPanel kind="form" className="sd-opop" label={T.optSp} title={T.optSp} closeLabel={T.close} onClose={() => setOpt(null)} trigger={() => hdOf(b.id)}>
                <label className="row">{T.spSize}<select value={b.size} onChange={(e) => update(b.id, { size: Number(e.target.value) as 16 | 32 | 48 } as Partial<EBlock>)}>
                  <option value={16}>{T.sp16}</option><option value={32}>{T.sp32}</option><option value={48}>{T.sp48}</option>
                </select></label>
              </PopPanel>
            )}
          </div>
          );
        })}
      </div>
      <button type="button" className="sd-addline" onClick={() => {
        const last = blocks[blocks.length - 1];
        if (last && blank(last)) { focusId.current = last.id; setBlocks((l) => [...l]); } else insertKind(last?.id ?? null, "p", false);
      }}><LkIcon name="plus" />{T.addLine}</button>
      {vm && <VarMenu opts={varOpts} q={vm.q} idx={vm.idx} def={vdef} setDef={setVdef} onPick={insertVar} onClose={() => { setVm(null); setVdef(""); }} style={{ top: vm.top, left: vm.left }} T={T} trigger={() => vbtn.current} />}
      {slash && (
        <PopPanel kind="menu" className="sd-slash" role="listbox" label={T.slashLabel} style={{ top: slash.top, left: slash.left }} onClose={() => setSlash(null)}>
          {kinds.map((k, i) => {
            const head = k.g !== g ? T[k.g] : ""; g = k.g;
            return (
              <div key={k.t}>
                {head && <div className="grp">{head}</div>}
                <button type="button" role="option" aria-selected={i === idx} onMouseDown={(e) => { e.preventDefault(); pickKind(k); }}>
                  <i>{k.ic || <LkIcon name={k.t === "img" ? "image" : "link"} />}</i><span><b>{T[`k.${k.t}`]}</b><small>{T[`k.${k.t}.d`]}</small></span>
                </button>
              </div>
            );
          })}
          {!kinds.length && <div className="none">{T.slashNone.replace("{q}", q)}</div>}
          <div className="foot">{T.slashFoot}</div>
        </PopPanel>
      )}
      {bub && (
        <PopPanel kind="bar" className="sd-bub" label={T.bubLabel} style={{ top: bub.top, left: bub.left }} onClose={() => {}}>
          <button type="button" aria-label={T.bold} aria-pressed={bub.bold} onMouseDown={cmd(() => document.execCommand("bold"))}><LkIcon name="bold" /></button>
          <button type="button" aria-label={T.italic} aria-pressed={bub.italic} onMouseDown={cmd(() => document.execCommand("italic"))}><LkIcon name="italic" /></button>
          <button type="button" onMouseDown={cmd(() => { const u = window.prompt(T.linkPrompt, "https://"); if (u && isHttpUrl(u)) document.execCommand("createLink", false, u); })}><LkIcon name="link" />{T.link}</button>
          <span className="sp" />
          <button type="button" onMouseDown={cmd(() => document.execCommand("insertHTML", false, `<span class="sd-var" contenteditable="false" data-var="1" data-label="${escH(T.varLabel)}"></span>&nbsp;`))}>{`{${T.varLabel}}`}</button>
        </PopPanel>
      )}
    </div>
  );
}

// 글 칸: 처음 한 번만 글을 채우고 이후에는 화면이 내용을 들고 있다(React 가 다시 그려도 건드리지 않는다)
function RichText({ b, label, ph, onInput, onKeyDown, onPaste }: {
  b: EBlock; label: string; ph: string; onInput: (e: React.FormEvent<HTMLElement>) => void; onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void; onPaste: (e: React.ClipboardEvent) => void;
}) {
  const html = useRef<string | null>(null);
  if (html.current === null) html.current = "runs" in b ? runsHtml(b.runs, label) : "items" in b ? b.items.map((it) => `<li>${runsHtml(it, label)}</li>`).join("") : b.type === "btn" ? escH(b.label) : "";
  const common = { contentEditable: true, suppressContentEditableWarning: true, "data-bid": b.id, onInput, onKeyDown, onPaste, dangerouslySetInnerHTML: { __html: html.current } } as const;
  if (b.type === "ul") return <ul className="sd-tx" {...common} />;
  if (b.type === "ol") return <ol className="sd-tx" {...common} />;
  if (b.type === "btn") return <span className="lbl" data-ph={ph} {...common} />;
  return <div className="sd-tx" data-ph={ph} {...common} />;
}

// 버튼 색: 색 고르기와 코드 칸. 코드 칸은 치는 동안 형식이 안 맞을 수 있어 맞을 때만 블록에 올린다
function BtnColor({ value, T, onPick }: { value: string; T: Record<string, string>; onPick: (c: string) => void }) {
  const [hex, setHex] = useState<string | null>(null);
  return (
    <span className="bcol" title={T.btnColor}>
      <input type="color" value={value} aria-label={T.btnColor} onChange={(e) => { setHex(null); onPick(e.target.value.toUpperCase()); }} />
      <input className="hex" value={hex ?? value} maxLength={7} aria-label={T.btnColorCode}
        onChange={(e) => { const raw = e.target.value.trim(), c = raw.startsWith("#") ? raw : `#${raw}`; setHex(raw); if (isHex(c)) onPick(c.toUpperCase()); }}
        onBlur={() => setHex(null)} />
    </span>
  );
}
