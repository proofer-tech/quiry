import { t, type Locale } from "@/lib/i18n";
import type { SaveState } from "@/hooks/useSaveState";

// 저장 결과 문구. failKey 는 화면마다 다른 실패 문구 키.
export function SaveStatus({ state, failKey, locale }: { state: SaveState; failKey: string; locale: Locale }) {
  return (
    <>
      {state === "saved" && <span className="q-muted" role="status">{t(locale, "common.saved")}</span>}
      {state === "error" && <span className="q-muted" role="alert" style={{ color: "var(--q-danger)" }}>{t(locale, failKey)}</span>}
    </>
  );
}
