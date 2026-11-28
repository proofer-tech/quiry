// 위젯이 설치된 사이트의 파비콘. 아직 못 받았으면 이름 첫 글자를 칸에 둔다
export default function SiteIcon({ src, name }: { src: string | null; name: string }) {
  return (
    <span className="q-fav" aria-hidden="true">
      {src ? <img src={src} alt="" width={16} height={16} decoding="async" /> : (name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
