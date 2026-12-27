import StarterKit from "@tiptap/starter-kit";
import { Table, TableRow, TableHeader, TableCell } from "@tiptap/extension-table";
import { MarkdownManager } from "@tiptap/markdown";
import { Node, type AnyExtension } from "@tiptap/core";

// 위지윅이 켜는 서식은 공개 MdBlock(src/lib/term-md.tsx)이 그리는 범위(굵게, 기울임, 링크, 글머리/번호 목록, 표)다. 제목, 취소선, 코드, 인용, 이미지, 구분선은 끈다.
export const SITE_TOKEN = "{사이트 이름}";
// {사이트 이름}: 본문에서 연두 칩으로 보이고 한 덩어리로 지워지는 인라인 atom. 저장 값은 글자 그대로 {사이트 이름}.
export const SiteSlot = Node.create({
  name: "siteSlot", group: "inline", inline: true, atom: true, selectable: true,
  addOptions: () => ({ label: "" }),
  parseHTML: () => [{ tag: "span[data-slot]" }],
  renderHTML() { return ["span", { "data-slot": "", class: "slot", contenteditable: "false" }, this.options.label || SITE_TOKEN]; },
  markdownTokenizer: {
    name: "siteSlot", level: "inline", start: (src: string) => src.indexOf(SITE_TOKEN),
    tokenize: (src: string) => (src.startsWith(SITE_TOKEN) ? { type: "siteSlot", raw: SITE_TOKEN } : undefined),
  },
  parseMarkdown: () => ({ type: "siteSlot" }),
  renderMarkdown: () => SITE_TOKEN,
});
// siteLabel: 칩에 보이는 글(계정 언어). 저장 값에는 영향이 없다
export const extensions = (siteLabel = ""): AnyExtension[] => [
  StarterKit.configure({ heading: false, strike: false, code: false, codeBlock: false, blockquote: false, horizontalRule: false, underline: false, link: { openOnClick: false, autolink: false, protocols: ["http", "https", "mailto"] } }),
  Table, TableRow, TableHeader, TableCell, SiteSlot.configure({ label: siteLabel }),
  // @tiptap/markdown 은 에디터 쪽에서 Markdown 확장으로 붙인다(use-editor 에서 추가)
];

// ponytail: Tiptap 직렬화가 `[`를 `\[`로 이스케이프하고 표를 열 너비로 정렬해서, 저장 값이 원문과 달라지고 MdBlock 에 역슬래시가 보인다. 후처리로 되돌린다. 문서에 `\[` 를 의도한 글이 생기면 직렬화기를 확장한다.
export function normalize(md: string): string {
  return md
    .replace(/\\([[\]])/g, "$1")
    .split("\n")
    .map((l) => (l.startsWith("|") ? l.replace(/ {2,}/g, " ").replace(/-{4,}/g, "---") : l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// 테스트와 서버 없이 쓰는 변환기. 에디터 인스턴스의 getMarkdown() 도 같은 normalize 를 거친다.
export const mdManager = () => new MarkdownManager({ extensions: extensions() });
export const roundtrip = (md: string) => { const m = mdManager(); return normalize(m.serialize(m.parse(md))); };
