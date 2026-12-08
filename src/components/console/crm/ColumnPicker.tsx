"use client";

import { Popover } from "../Popover";
import Icon from "../Icon";

// 고객 목록 '열' 버튼: 추가 필드 열을 켜고 끈다. 체크를 바꾸면 바로 내 설정(memberships.contact_columns)에 저장한다.
export default function ColumnPicker({ label, empty, fields, on, action }: { label: string; empty: string; fields: { id: string; name: string }[]; on: string[]; action: (f: FormData) => Promise<void> }) {
  return (
    <Popover className="q-menu" summary={<summary className="q-btn outline sm-h" role="button" aria-haspopup="true"><Icon name="columns" />{label}</summary>}>
      <form className="q-pop" action={action} onChange={(e) => e.currentTarget.requestSubmit()}>
        {fields.length === 0 ? <small>{empty}</small> : fields.map((d) => (
          <label key={d.id} className="q-check"><input type="checkbox" name="col" value={d.id} defaultChecked={on.includes(d.id)} />{d.name}</label>
        ))}
      </form>
    </Popover>
  );
}
