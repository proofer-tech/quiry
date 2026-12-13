"use client";
import { useFormStatus } from "react-dom";
import { t, type Locale } from "@/lib/i18n";
import Icon from "@/components/console/Icon";

function Btn({ blocked, locale }: { blocked: boolean; locale: Locale }) {
  const { pending } = useFormStatus();
  return <button className="qf-btn" aria-disabled={blocked || pending} aria-describedby={blocked ? "qf-new-tip" : undefined} onClick={(e) => { if (blocked) e.preventDefault(); }}><Icon name="plus" />{t(locale, "form.fl.new")}</button>;
}

// 새 설문. 한도에 닿으면 눌러도 아무 일이 없고 이유 툴팁이 뜬다(서버도 다시 막는다)
export default function NewButton({ action, blocked, tip, locale }: { action: () => Promise<void>; blocked: boolean; tip: string; locale: Locale }) {
  return (
    <form action={action} className="qf-newwrap">
      {blocked && <span className="qf-tip" role="tooltip" id="qf-new-tip">{tip}</span>}
      <Btn blocked={blocked} locale={locale} />
    </form>
  );
}
