import { avatarView, type AvatarFields } from "@/lib/avatar";

// 운영자 아바타. 사진(올린 것, Google)이 있으면 사진, 없으면 배경색 위에 기본 그림, 그림도 없으면 글자.
// 서버와 브라우저 어디서든 쓴다. size: "" 36px, "sm" 28px, "lg" 48px, "xl" 72px
export default function Avatar({ who, label, size = "sm" }: { who: AvatarFields; label: string; size?: "" | "sm" | "lg" | "xl" }) {
  const v = avatarView(who);
  return (
    <span className={`q-av${size ? ` ${size}` : ""}`} style={{ background: v.src ? v.bg : undefined }} aria-hidden="true">
      {v.src ? <img src={v.src} alt="" /> : (label.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
