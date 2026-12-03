"use client";
import { useFormStatus } from "react-dom";
import Icon from "@/components/console/Icon";

function Btn({ blocked }: { blocked: boolean }) {
  const { pending } = useFormStatus();
  return <button className="qf-btn" aria-disabled={blocked || pending} aria-describedby={blocked ? "qf-new-tip" : undefined} onClick={(e) => { if (blocked) e.preventDefault(); }}><Icon name="plus" />새 설문</button>;
}

// 새 설문. 한도에 닿으면 눌러도 아무 일이 없고 이유 툴팁이 뜬다(서버도 다시 막는다)
export default function NewButton({ action, blocked, tip }: { action: () => Promise<void>; blocked: boolean; tip: string }) {
  return (
    <form action={action} className="qf-newwrap">
      {blocked && <span className="qf-tip" role="tooltip" id="qf-new-tip">{tip}</span>}
      <Btn blocked={blocked} />
    </form>
  );
}
