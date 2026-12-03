"use client";
import { Popover } from "@/components/console/Popover";
import Icon from "@/components/console/Icon";

// 설문 줄의 더 보기: 보관하기 또는 꺼내기 하나
export default function RowMenu({ title, label, action, icon }: { title: string; label: string; action: () => Promise<void>; icon: string }) {
  return (
    <Popover className="qf-kebab-wrap" summary={<summary className="qf-kebab" aria-label={`${title} 더 보기`} aria-haspopup="menu"><Icon name="more" /></summary>}>
      <form action={action} className="qf-menu" role="menu"><button className="qf-menu-item" role="menuitem"><Icon name={icon} />{label}</button></form>
    </Popover>
  );
}
