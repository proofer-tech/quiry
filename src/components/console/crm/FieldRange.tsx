"use client";

import { useRef } from "react";

// 숫자와 날짜 범위 조건: 두 칸의 값을 숨은 입력 f.<id>=<시작>..<끝> 하나로 합친다(주소 규칙은 docs/contact-tags.md 4절).
// 자식 onChange 가 부모 폼의 change 보다 먼저 돌아서, 폼이 자동 제출하기 전에 숨은 값이 맞춰진다.
export default function FieldRange({ id, kind, value, from, to }: { id: string; kind: "number" | "date"; value: string; from: string; to: string }) {
  const a = useRef<HTMLInputElement>(null), b = useRef<HTMLInputElement>(null), h = useRef<HTMLInputElement>(null);
  const [v0, v1] = value.includes("..") ? value.split("..") : [value, value];
  const sync = () => { const x = a.current!.value, y = b.current!.value; h.current!.value = x || y ? `${x}..${y}` : ""; };
  return (
    <span className="q-frange">
      <input ref={h} type="hidden" name={`f.${id}`} defaultValue={value} />
      <input ref={a} type={kind} className="q-input sm" aria-label={from} defaultValue={v0} onChange={sync} />
      <span aria-hidden="true">~</span>
      <input ref={b} type={kind} className="q-input sm" aria-label={to} defaultValue={v1} onChange={sync} />
    </span>
  );
}
