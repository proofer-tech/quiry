"use client";

import { useRef } from "react";

// 태그 체크 목록: 고른 id 를 숨은 입력 tag=<id>,<id> 하나로 합친다(주소 규칙은 docs/contact-tags.md 4절).
// 체크박스 자체에는 name 이 없어 폼이 따로 보내지 않는다. 자식 onChange 가 폼의 자동 제출보다 먼저 돈다.
export default function TagPicker({ tags, selected }: { tags: { id: string; name: string; color: string; n: number }[]; selected: string[] }) {
  const box = useRef<HTMLDivElement>(null), h = useRef<HTMLInputElement>(null);
  const sync = () => { h.current!.value = [...box.current!.querySelectorAll<HTMLInputElement>("input[data-id]:checked")].map((i) => i.dataset.id).join(","); };
  return (
    <div ref={box} className="q-side-group">
      <input ref={h} type="hidden" name="tag" defaultValue={selected.join(",")} />
      {tags.map((x) => (
        <label key={x.id} className={`q-nav-item q-opt${selected.includes(x.id) ? " on" : ""}`}>
          <input type="checkbox" data-id={x.id} defaultChecked={selected.includes(x.id)} onChange={sync} />
          <span className={`q-tdot ${x.color}`} aria-hidden="true" /><span>{x.name}</span><span className="n">{x.n}</span>
        </label>
      ))}
    </div>
  );
}
