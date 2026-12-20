"use client";
import { useEffect } from "react";

// 임베드(embed=inline)인데 Business 가 아닐 때: 아무것도 그리지 않고 부모 로더에 알린다. 로더가 iframe 을 지운다
export default function Unavailable() {
  useEffect(() => {
    let o = location.origin;
    try { if (document.referrer) o = new URL(document.referrer).origin; } catch { /* 같은 origin */ }
    if (window.parent !== window) window.parent.postMessage({ quiry: true, type: "form-unavailable" }, o);
  }, []);
  return null;
}
