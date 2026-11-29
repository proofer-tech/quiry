"use client";
import { useCopy } from "@/hooks/useCopy";
import { t, type Locale } from "@/lib/i18n";

export default function CopyButton({ text, label, locale, className = "q-btn outline" }: { text: string; label: string; locale: Locale; className?: string }) {
  const { copied, copy } = useCopy();
  return (
    <button type="button" className={className} style={{ alignSelf: "stretch", height: "auto", minHeight: 30 }} onClick={() => copy(text)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>
      <span aria-live="polite">{copied !== null ? t(locale, "common.copied") : label}</span>
    </button>
  );
}
