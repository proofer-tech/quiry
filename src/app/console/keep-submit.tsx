"use client";
import { useEffect, useRef, useState } from "react";

// 고르기 화면 제출 버튼: 라디오를 바꾸면 문구의 이름도 바뀐다. 서버가 슬러그별 문구를 다 그려 주므로 JS 가 꺼져 있어도 처음 선택된 이름 문구 그대로 제출된다.
export default function KeepSubmit({ labels, initial }: { labels: Record<string, string>; initial: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [slug, setSlug] = useState(initial);
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const on = () => setSlug(String(new FormData(form).get("keep") ?? initial));
    form.addEventListener("change", on);
    return () => form.removeEventListener("change", on);
  }, [initial]);
  return <button ref={ref} className="btn go">{labels[slug] ?? labels[initial]}</button>;
}
