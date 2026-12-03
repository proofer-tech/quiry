import "./avatar-stack.css";

export type AvatarStackItem = { animal: string; color: "sky" | "yellow" | "orange" | "green" | "blue" | "red" | "pink" | "purple" | "lime" | "mint" };

// 여러 프로필을 겹쳐 보이는 묶음. 보드 CmpAvatarStack. 하나씩 번갈아 튀는 움직임은 css 가 맡는다
// ponytail: 번갈아 튀는 지연은 앞 4명까지만 정해 둔다. 더 많이 쓰게 되면 지연을 인라인 변수로 바꾼다
export default function AvatarStack({ items, size = "sm", label, more }: { items: AvatarStackItem[]; size?: "sm" | "md"; label: string; more?: number }) {
  return (
    <span className="cas" data-size={size} role="img" aria-label={label}>
      {items.map((it, i) => <span key={`${it.animal}${i}`} className="cas-i" data-c={it.color}><img src={`/avatars/${it.animal}.webp`} alt="" /></span>)}
      {!!more && <span className="cas-more">+{more}</span>}
    </span>
  );
}
